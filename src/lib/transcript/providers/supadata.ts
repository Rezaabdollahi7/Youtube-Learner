import { z } from "zod";
import { AppError } from "@/lib/errors";
import { FetchFailed, fetchWithTimeout } from "@/lib/http";
import { YOUTUBE_ID } from "@/lib/youtube/url";
import type { FetchTranscriptOptions, RawTranscript, TranscriptProvider } from "../types";

/**
 * Supadata transcript adapter — official REST API (https://docs.supadata.ai, API v1.3.0).
 *
 *   GET {base}/transcript?url=…&lang=en&text=false&mode=native     header: x-api-key
 *     200 → Transcript { content: [{ text, offset(ms), duration(ms), lang }], lang, availableLangs }
 *     202 → { jobId }  → poll GET {base}/transcript/{jobId} until status completed | failed
 *     206 transcript-unavailable · 401 · 402 · 403 · 404 · 429 limit-exceeded · 5xx
 *
 * Only Supadata's documented API is used. The service fetches existing captions itself; this
 * app never contacts YouTube for captions and never downloads audio or video.
 */
export interface SupadataConfig {
  apiKey: string;
  baseUrl: string;
  /** native: existing captions only. auto: Supadata may generate a transcript with AI (more credits). */
  mode: "native" | "auto";
  requestTimeoutMs: number;
  jobTimeoutMs: number;
  pollIntervalMs?: number;
  /** Stored on Video.transcriptSource. */
  sourceLabel?: string;
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

// --- documented response shapes ---------------------------------------------------------
const chunkSchema = z.object({
  text: z.string(),
  offset: z.number().nonnegative(),
  duration: z.number().nonnegative(),
  lang: z.string().optional(),
});
const transcriptSchema = z.object({
  content: z.array(chunkSchema),
  lang: z.string(),
  availableLangs: z.array(z.string()).default([]),
});
const jobIdSchema = z.object({ jobId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/) });
const errorSchema = z.object({
  error: z.string(),
  message: z.string().optional(),
  details: z.string().optional(),
  upgradeUrl: z.string().optional(),
});
const jobResultSchema = z.object({
  status: z.enum(["queued", "active", "completed", "failed"]),
  error: errorSchema.nullable().optional(),
  content: z.array(chunkSchema).optional(),
  lang: z.string().optional(),
  availableLangs: z.array(z.string()).optional(),
});

type SupadataError = z.infer<typeof errorSchema>;

export class SupadataTranscriptProvider implements TranscriptProvider {
  readonly id: string;
  private readonly fetchImpl: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly now: () => number;
  private readonly baseUrl: string;

  constructor(private readonly config: SupadataConfig) {
    if (!config.apiKey) throw new AppError("TRANSCRIPT_SOURCE_NOT_CONFIGURED", { status: 503, detail: "SUPADATA_API_KEY is not set" });
    this.id = config.sourceLabel ?? "supadata";
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.fetchImpl = config.fetch ?? fetch;
    this.sleep = config.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.now = config.now ?? Date.now;
  }

  async fetch(youtubeId: string, opts: FetchTranscriptOptions): Promise<RawTranscript> {
    if (!YOUTUBE_ID.test(youtubeId)) throw new AppError("INVALID_URL", { detail: `bad id ${youtubeId}` });
    const params = new URLSearchParams({
      url: `https://www.youtube.com/watch?v=${youtubeId}`,
      lang: opts.language,
      text: "false",
      mode: this.config.mode,
    });
    const { status, body } = await this.request(`${this.baseUrl}/transcript?${params}`);

    if (status === 202 || (status === 200 && isJob(body))) {
      const job = jobIdSchema.safeParse(body);
      if (!job.success) throw invalid("202 without a valid jobId", body);
      return this.pollJob(job.data.jobId, opts.language);
    }
    if (status === 200) {
      const t = transcriptSchema.safeParse(body);
      if (!t.success) throw invalid(`transcript shape: ${t.error.issues[0]?.message}`, body);
      return this.toRaw(t.data, opts.language);
    }
    throw mapError(status, body);
  }

  private async pollJob(jobId: string, language: string): Promise<RawTranscript> {
    const deadline = this.now() + this.config.jobTimeoutMs;
    let interval = this.config.pollIntervalMs ?? 2_000;
    while (this.now() < deadline) {
      await this.sleep(interval);
      const { status, body } = await this.request(`${this.baseUrl}/transcript/${encodeURIComponent(jobId)}`).catch(
        (err: unknown) => {
          // A dropped poll is not fatal while there is time left.
          if (err instanceof AppError && err.transient) return { status: -1, body: null };
          throw err;
        },
      );
      if (status === -1 || status === 429 || status >= 500) {
        interval = Math.min(interval * 2, 15_000);
        continue;
      }
      if (status !== 200) throw mapError(status, body);
      const job = jobResultSchema.safeParse(body);
      if (!job.success) throw invalid(`job shape: ${job.error.issues[0]?.message}`, body);
      if (job.data.status === "failed") {
        throw job.data.error ? mapErrorCode(job.data.error) : invalid("job failed without an error", body);
      }
      if (job.data.status === "completed") {
        const t = transcriptSchema.safeParse(job.data);
        if (!t.success) throw invalid(`completed job shape: ${t.error.issues[0]?.message}`, body);
        return this.toRaw(t.data, language);
      }
    }
    throw new AppError("TRANSCRIPT_SERVICE_BUSY", { transient: true, status: 504, detail: `job ${jobId} not done after ${this.config.jobTimeoutMs} ms` });
  }

  private toRaw(t: z.infer<typeof transcriptSchema>, language: string): RawTranscript {
    const lang = t.lang.toLowerCase();
    if (!lang.startsWith(language)) {
      // Supadata falls back to the first available language when the requested one is missing.
      throw new AppError("NON_ENGLISH_TRANSCRIPT", { status: 422, detail: `got ${t.lang}; available ${t.availableLangs.join(",")}` });
    }
    if (!t.content.length) throw new AppError("NO_TRANSCRIPT", { status: 422, detail: "empty content" });
    return {
      language: lang,
      source: this.id,
      cues: t.content.map((c) => ({ startMs: c.offset, endMs: c.offset + c.duration, text: c.text })),
    };
  }

  private async request(url: string): Promise<{ status: number; body: unknown }> {
    let res: Response;
    try {
      res = await fetchWithTimeout(url, {
        timeoutMs: this.config.requestTimeoutMs,
        fetchImpl: this.fetchImpl,
        headers: { "x-api-key": this.config.apiKey, accept: "application/json" },
      });
    } catch (err) {
      if (err instanceof FetchFailed) {
        throw new AppError("TRANSCRIPT_SERVICE_BUSY", {
          transient: true,
          status: 504,
          detail: `supadata ${err.timedOut ? "timeout" : "network error"}: ${err.message}`,
          cause: err,
        });
      }
      throw err;
    }
    const text = await res.text();
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        if (res.ok) throw invalid(`non-JSON body (HTTP ${res.status})`, text.slice(0, 200));
        body = { error: res.status >= 500 ? "internal-error" : "invalid-request" };
      }
    }
    return { status: res.status, body };
  }
}

const isJob = (body: unknown) => typeof body === "object" && body !== null && "jobId" in body && !("content" in body);

function invalid(detail: string, body: unknown): AppError {
  return new AppError("TRANSCRIPT_SERVICE_ERROR", {
    status: 502,
    detail: `supadata invalid response: ${detail} · ${JSON.stringify(body)?.slice(0, 200)}`,
  });
}

function mapError(status: number, body: unknown): AppError {
  const parsed = errorSchema.safeParse(body);
  const e: SupadataError = parsed.success ? parsed.data : { error: "" };
  // The HTTP status decides when the body has no recognisable error code.
  const code =
    e.error ||
    ({ 206: "transcript-unavailable", 400: "invalid-request", 401: "unauthorized", 402: "upgrade-required", 403: "forbidden", 404: "not-found", 429: "limit-exceeded" } as Record<number, string>)[status] ||
    (status >= 500 ? "internal-error" : "invalid-request");
  return mapErrorCode({ ...e, error: code }, status);
}

function mapErrorCode(e: SupadataError, status = 0): AppError {
  const detail = `supadata ${status || "job"} ${e.error}: ${e.details ?? e.message ?? ""}`.trim();
  switch (e.error) {
    case "transcript-unavailable":
      return new AppError("NO_TRANSCRIPT", { status: 422, detail });
    case "forbidden":
      return new AppError("VIDEO_PRIVATE", { status: 422, detail });
    case "not-found":
      return new AppError("VIDEO_NOT_FOUND", { status: 422, detail });
    case "limit-exceeded":
      // upgradeUrl is present only when monthly credits are used up — never on rate limits.
      return e.upgradeUrl
        ? new AppError("TRANSCRIPT_QUOTA_EXCEEDED", { status: 503, detail })
        : new AppError("TRANSCRIPT_SERVICE_BUSY", { status: 503, transient: true, detail });
    case "upgrade-required":
    case "payment-failed":
      return new AppError("TRANSCRIPT_QUOTA_EXCEEDED", { status: 503, detail });
    case "internal-error":
    case "upstream-error":
      return new AppError("TRANSCRIPT_SERVICE_BUSY", { status: 503, transient: true, detail });
    default: // unauthorized, invalid-request, anything new
      return new AppError("TRANSCRIPT_SERVICE_ERROR", { status: 502, detail });
  }
}
