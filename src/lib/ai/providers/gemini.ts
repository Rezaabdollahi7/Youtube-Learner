import { AiError, aiErrorFromStatus } from "../errors";
import { BaseAiProvider, type BaseProviderOptions, type RawRequest, type RawResponse } from "../base-provider";
import { readSseData } from "../sse";
import { isAbortError, withDeadline } from "../timeout";

/**
 * Gemini adapter (Google AI Studio / Generative Language API, REST v1beta).
 * Docs: https://ai.google.dev/api/generate-content
 *
 * The API key is sent in the `x-goog-api-key` header (never in the URL, so it cannot
 * leak into proxy or access logs).
 */
export interface GeminiConfig extends BaseProviderOptions {
  apiKey: string;
  model: string;
  baseUrl: string;
  fetch?: typeof fetch;
}

// Shape of the parts of the response we read. Everything else is ignored.
interface GeminiPart {
  text?: string;
  thought?: boolean;
}
interface GeminiResponse {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}
interface GeminiErrorBody {
  error?: {
    code?: number;
    message?: string;
    status?: string;
    details?: { "@type"?: string; reason?: string; retryDelay?: string }[];
  };
}

const MODEL_NAME = /^[A-Za-z0-9._-]+$/;
const BLOCKING_FINISH = new Set(["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII", "RECITATION", "IMAGE_SAFETY"]);

export class GeminiProvider extends BaseAiProvider {
  readonly id = "gemini";
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;

  constructor(config: GeminiConfig) {
    super(config);
    if (!config.apiKey) throw new AiError("NOT_CONFIGURED", "GEMINI_API_KEY is not set");
    if (!MODEL_NAME.test(config.model)) throw new AiError("NOT_CONFIGURED", `Invalid GEMINI_MODEL "${config.model}"`);
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.fetchImpl = config.fetch ?? fetch;
  }

  private body(req: RawRequest) {
    return {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: req.messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      })),
      generationConfig: {
        ...(req.temperature !== undefined && { temperature: req.temperature }),
        ...(req.maxOutputTokens !== undefined && { maxOutputTokens: req.maxOutputTokens }),
        ...(req.jsonSchema && {
          responseMimeType: "application/json",
          responseJsonSchema: req.jsonSchema.schema,
        }),
      },
    };
  }

  private async post(method: "generateContent" | "streamGenerateContent", req: RawRequest, signal: AbortSignal) {
    const query = method === "streamGenerateContent" ? "?alt=sse" : "";
    const url = `${this.baseUrl}/models/${this.model}:${method}${query}`;
    const res = await this.fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": this.apiKey },
      body: JSON.stringify(this.body(req)),
      signal,
    });
    if (!res.ok) throw await toAiError(res);
    return res;
  }

  protected async complete(req: RawRequest): Promise<RawResponse> {
    const deadline = withDeadline(req.timeoutMs, req.signal);
    try {
      const res = await this.post("generateContent", req, deadline.signal);
      const data = (await res.json()) as GeminiResponse;
      return { text: extractText(data, true), usage: usageOf(data) };
    } catch (err) {
      throw normalise(deadline.toError(err));
    }
  }

  protected async *stream(req: RawRequest): AsyncIterable<string> {
    const deadline = withDeadline(req.timeoutMs, req.signal);
    try {
      const res = await this.post("streamGenerateContent", req, deadline.signal);
      if (!res.body) throw new AiError("UPSTREAM", "Gemini returned an empty stream");
      for await (const data of readSseData(res.body)) {
        const chunk = extractText(JSON.parse(data) as GeminiResponse, false);
        if (chunk) yield chunk;
      }
    } catch (err) {
      throw normalise(deadline.toError(err));
    }
  }
}

/** Concatenate the answer text, skipping "thought" parts that thinking models may return. */
function extractText(data: GeminiResponse, requireText: boolean): string {
  if (data.promptFeedback?.blockReason) {
    throw new AiError("BLOCKED", `Gemini blocked the prompt (${data.promptFeedback.blockReason})`);
  }
  const candidate = data.candidates?.[0];
  const reason = candidate?.finishReason;
  if (reason && BLOCKING_FINISH.has(reason)) {
    throw new AiError("BLOCKED", `Gemini stopped generation (${reason})`);
  }
  const text = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
  if (reason === "MAX_TOKENS") {
    throw new AiError("TRUNCATED", "Gemini output was cut off at maxOutputTokens");
  }
  if (requireText && !text) throw new AiError("UPSTREAM", "Gemini returned no text");
  return text;
}

function usageOf(data: GeminiResponse) {
  return {
    inputTokens: data.usageMetadata?.promptTokenCount,
    outputTokens: data.usageMetadata?.candidatesTokenCount,
  };
}

async function toAiError(res: Response): Promise<AiError> {
  let body: GeminiErrorBody = {};
  try {
    body = (await res.json()) as GeminiErrorBody;
  } catch {
    /* non-JSON error body */
  }
  const e = body.error;
  const message = `Gemini ${res.status}${e?.status ? ` ${e.status}` : ""}: ${e?.message ?? res.statusText}`;
  // An invalid key comes back as 400 INVALID_ARGUMENT with reason API_KEY_INVALID.
  if (e?.details?.some((d) => d.reason === "API_KEY_INVALID")) {
    return new AiError("AUTH", message, { status: res.status });
  }
  const retryDelay = e?.details?.find((d) => d["@type"]?.endsWith("RetryInfo"))?.retryDelay;
  const headerDelay = Number(res.headers.get("retry-after"));
  const retryAfterSec = retryDelay
    ? Number.parseFloat(retryDelay)
    : Number.isFinite(headerDelay) && headerDelay > 0
      ? headerDelay
      : undefined;
  return aiErrorFromStatus(res.status, message, retryAfterSec);
}

function normalise(err: unknown): unknown {
  if (err instanceof AiError) return err;
  if (isAbortError(err)) return err; // caller cancelled: propagate as-is
  if (err instanceof SyntaxError) return new AiError("UPSTREAM", "Gemini returned malformed JSON", { cause: err });
  return new AiError("UPSTREAM", `Gemini request failed: ${(err as Error)?.message ?? String(err)}`, { cause: err });
}
