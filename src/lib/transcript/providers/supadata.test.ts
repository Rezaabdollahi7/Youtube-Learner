import { describe, expect, it, vi } from "vitest";
import { normalizeTranscript } from "../normalize";
import { SupadataTranscriptProvider, type SupadataConfig } from "./supadata";
import { createSupadataMockFetch, type SupadataMockScenario } from "./supadata-mock";
import errForbidden from "./fixtures/supadata/error-forbidden.json";
import errNotFound from "./fixtures/supadata/error-not-found.json";
import errUnauthorized from "./fixtures/supadata/error-unauthorized.json";
import errUpgrade from "./fixtures/supadata/error-upgrade-required.json";
import jobFailed from "./fixtures/supadata/job-failed-unavailable.json";
import jobId from "./fixtures/supadata/job-id.json";
import transcriptEn from "./fixtures/supadata/transcript-en.json";

const ID = "aircAruvnKk";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function make(fetchImpl: typeof fetch, over: Partial<SupadataConfig> = {}) {
  let clock = 0;
  return new SupadataTranscriptProvider({
    apiKey: "test-key",
    baseUrl: "https://api.supadata.ai/v1/",
    mode: "native",
    requestTimeoutMs: 5_000,
    jobTimeoutMs: 60_000,
    pollIntervalMs: 2_000,
    fetch: fetchImpl,
    sleep: async (ms) => {
      clock += ms;
    },
    now: () => clock,
    ...over,
  });
}
const scenario = (s: SupadataMockScenario) => make(createSupadataMockFetch(s));
const get = (p: SupadataTranscriptProvider) => p.fetch(ID, { language: "en" });

describe("SupadataTranscriptProvider — request", () => {
  it("calls the documented endpoint with x-api-key and the expected query", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(json(transcriptEn));
    await get(make(f));
    const [url, init] = f.mock.calls[0]!;
    const u = new URL(String(url));
    expect(u.origin + u.pathname).toBe("https://api.supadata.ai/v1/transcript");
    expect(Object.fromEntries(u.searchParams)).toEqual({
      url: `https://www.youtube.com/watch?v=${ID}`,
      lang: "en",
      text: "false",
      mode: "native",
    });
    expect((init!.headers as Record<string, string>)["x-api-key"]).toBe("test-key");
    expect(String(url)).not.toContain("test-key");
  });

  it("refuses to start without a key and never sends an unvalidated id", async () => {
    expect(() => make(vi.fn(), { apiKey: "" })).toThrowError(expect.objectContaining({ code: "TRANSCRIPT_SOURCE_NOT_CONFIGURED" }));
    const f = vi.fn<typeof fetch>();
    await expect(make(f).fetch("../../x", { language: "en" })).rejects.toMatchObject({ code: "INVALID_URL" });
    expect(f).not.toHaveBeenCalled();
  });
});

describe("SupadataTranscriptProvider — responses (documented shapes)", () => {
  it("200: maps offset/duration (ms) to cues and normalises like any source", async () => {
    const raw = await get(scenario("transcript"));
    expect(raw).toMatchObject({ language: "en", source: "supadata" });
    expect(raw.cues).toHaveLength(transcriptEn.content.length);
    expect(raw.cues[0]).toEqual({
      startMs: transcriptEn.content[0]!.offset,
      endMs: transcriptEn.content[0]!.offset + transcriptEn.content[0]!.duration,
      text: transcriptEn.content[0]!.text,
    });
    const n = normalizeTranscript(raw);
    expect(n.segments.length).toBeGreaterThan(5);
    expect(n.segments.length).toBeLessThan(raw.cues.length);
  });

  it("202: polls the job (queued → active → completed)", async () => {
    const f = createSupadataMockFetch("async");
    const spy = vi.fn(f);
    const raw = await get(make(spy));
    expect(raw.cues.length).toBe(transcriptEn.content.length);
    const paths = spy.mock.calls.map((c) => new URL(String(c[0])).pathname);
    expect(paths).toEqual([
      "/v1/transcript",
      `/v1/transcript/${jobId.jobId}`,
      `/v1/transcript/${jobId.jobId}`,
      `/v1/transcript/${jobId.jobId}`,
    ]);
  });

  it("202: a failed job maps its error code", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(json(jobId, 202)).mockResolvedValueOnce(json(jobFailed));
    await expect(get(make(f))).rejects.toMatchObject({ code: "NO_TRANSCRIPT", transient: false });
  });

  it("202: gives up after the job timeout as a transient failure", async () => {
    const f = vi.fn<typeof fetch>().mockImplementation(async (u) =>
      String(u).includes(jobId.jobId) ? json({ status: "active", error: null }) : json(jobId, 202),
    );
    await expect(get(make(f, { jobTimeoutMs: 10_000 }))).rejects.toMatchObject({ code: "TRANSCRIPT_SERVICE_BUSY", transient: true });
  });

  it("202: keeps polling through a rate-limited or dropped poll", async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json(jobId, 202))
      .mockResolvedValueOnce(json({ error: "limit-exceeded", message: "x", details: "y" }, 429))
      .mockRejectedValueOnce(new TypeError("fetch failed"))
      .mockResolvedValueOnce(json({ status: "completed", error: null, ...transcriptEn }));
    expect((await get(make(f))).cues.length).toBe(transcriptEn.content.length);
  });

  it.each([
    ["unavailable", "NO_TRANSCRIPT", false],
    ["rate-limit", "TRANSCRIPT_SERVICE_BUSY", true],
    ["quota", "TRANSCRIPT_QUOTA_EXCEEDED", false],
    ["server-error", "TRANSCRIPT_SERVICE_BUSY", true],
    ["non-english", "NON_ENGLISH_TRANSCRIPT", false],
    ["invalid", "TRANSCRIPT_SERVICE_ERROR", false],
  ] as const)("scenario %s → %s (transient: %s)", async (s, code, transient) => {
    await expect(get(scenario(s))).rejects.toMatchObject({ code, transient });
  });

  it.each([
    [errUnauthorized, 401, "TRANSCRIPT_SERVICE_ERROR"],
    [errUpgrade, 402, "TRANSCRIPT_QUOTA_EXCEEDED"],
    [errForbidden, 403, "VIDEO_PRIVATE"],
    [errNotFound, 404, "VIDEO_NOT_FOUND"],
    [{ error: "upstream-error", message: "m", details: "d" }, 502, "TRANSCRIPT_SERVICE_BUSY"],
    [{ error: "something-new", message: "m", details: "d" }, 418, "TRANSCRIPT_SERVICE_ERROR"],
  ])("documented error %j (HTTP %i) → %s", async (body, status, code) => {
    await expect(get(make(vi.fn<typeof fetch>().mockResolvedValue(json(body, status))))).rejects.toMatchObject({ code });
  });

  it("maps by HTTP status when the error body is missing or not JSON", async () => {
    await expect(get(make(vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 206 }))))).rejects.toMatchObject({ code: "NO_TRANSCRIPT" });
    await expect(get(make(vi.fn<typeof fetch>().mockResolvedValue(new Response("oops", { status: 503 }))))).rejects.toMatchObject({
      code: "TRANSCRIPT_SERVICE_BUSY",
      transient: true,
    });
  });

  it.each([
    ["missing content", { lang: "en", availableLangs: ["en"] }],
    ["offset as string", { content: [{ text: "a", offset: "1", duration: 1 }], lang: "en", availableLangs: [] }],
    ["plain-text content", { content: "just text", lang: "en", availableLangs: ["en"] }],
    ["bad jobId", { jobId: "../../etc" }],
  ])("rejects an invalid 200 body (%s)", async (_n, body) => {
    await expect(get(make(vi.fn<typeof fetch>().mockResolvedValue(json(body))))).rejects.toMatchObject({ code: "TRANSCRIPT_SERVICE_ERROR" });
  });

  it("treats network errors and request timeouts as transient", async () => {
    await expect(get(make(vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed"))))).rejects.toMatchObject({
      code: "TRANSCRIPT_SERVICE_BUSY",
      transient: true,
    });
    const hang: typeof fetch = (_u, init) => new Promise((_r, reject) => init?.signal?.addEventListener("abort", () => reject(init.signal?.reason)));
    await expect(get(make(hang, { requestTimeoutMs: 30 }))).rejects.toMatchObject({ code: "TRANSCRIPT_SERVICE_BUSY", transient: true });
  });

  it("rejects an empty transcript", async () => {
    await expect(get(make(vi.fn<typeof fetch>().mockResolvedValue(json({ content: [], lang: "en", availableLangs: ["en"] }))))).rejects.toMatchObject({
      code: "NO_TRANSCRIPT",
    });
  });
});
