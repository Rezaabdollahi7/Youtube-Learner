import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AiError } from "../errors";
import { GeminiProvider } from "./gemini";

const schema = z.object({ titleFa: z.string().min(1), score: z.number().int().min(1).max(5) });

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });
}
const ok = (text: string, extra: Record<string, unknown> = {}) =>
  jsonResponse({
    candidates: [{ content: { parts: [{ text }] }, finishReason: "STOP", ...extra }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
  });

function make(fetchImpl: typeof fetch, timeoutMs = 5_000) {
  return new GeminiProvider({
    apiKey: "test-key",
    model: "gemini-flash-latest",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    timeoutMs,
    fetch: fetchImpl,
    retry: { attempts: 3, sleep: async () => {} },
  });
}

describe("GeminiProvider", () => {
  it("refuses to start without a key", () => {
    expect(() => new GeminiProvider({ apiKey: "", model: "m", baseUrl: "https://x", timeoutMs: 1 })).toThrowError(
      expect.objectContaining({ code: "NOT_CONFIGURED" }),
    );
  });

  it("rejects model names that could alter the URL path", () => {
    expect(
      () => new GeminiProvider({ apiKey: "k", model: "../files", baseUrl: "https://x", timeoutMs: 1 }),
    ).toThrowError(expect.objectContaining({ code: "NOT_CONFIGURED" }));
  });

  it("sends key in header, JSON schema in generationConfig, and validates the reply", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(ok('{"titleFa":"سلام","score":4}'));
    const result = await make(fetchMock).generateObject({ schema, name: "t", system: "sys", prompt: "hi" });

    expect(result.object).toEqual({ titleFa: "سلام", score: 4 });
    expect(result.usage).toEqual({ inputTokens: 10, outputTokens: 5 });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent",
    );
    expect(String(url)).not.toContain("test-key");
    expect((init!.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    const body = JSON.parse(String(init!.body));
    expect(body.systemInstruction.parts[0].text).toBe("sys");
    expect(body.generationConfig.responseMimeType).toBe("application/json");
    expect(body.generationConfig.responseJsonSchema.properties.score.type).toBe("integer");
    expect(body.generationConfig.responseJsonSchema.$schema).toBeUndefined();
  });

  it("ignores thought parts from thinking models", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        candidates: [
          {
            content: { parts: [{ text: "thinking…", thought: true }, { text: '{"titleFa":"الف","score":2}' }] },
            finishReason: "STOP",
          },
        ],
      }),
    );
    const { object } = await make(fetchMock).generateObject({ schema, name: "t", system: "s", prompt: "p" });
    expect(object.score).toBe(2);
  });

  it("does one repair round-trip when the output fails validation", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(ok('{"titleFa":"الف","score":9}'))
      .mockResolvedValueOnce(ok('{"titleFa":"الف","score":5}'));
    const { object } = await make(fetchMock).generateObject({ schema, name: "t", system: "s", prompt: "p" });
    expect(object.score).toBe(5);
    const repairBody = JSON.parse(String(fetchMock.mock.calls[1]![1]!.body));
    expect(repairBody.contents).toHaveLength(3);
    expect(repairBody.contents[1].role).toBe("model");
    expect(repairBody.contents[2].parts[0].text).toContain("score");
  });

  it("throws INVALID_OUTPUT when both repair rounds also fail", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation(async () => ok("not json"));
    await expect(make(fetchMock).generateObject({ schema, name: "t", system: "s", prompt: "p" })).rejects.toMatchObject({
      code: "INVALID_OUTPUT",
    });
    expect(fetchMock).toHaveBeenCalledTimes(3); // first reply + 2 repairs
  });

  it("retries 429 / 503 and then succeeds", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(
          {
            error: {
              code: 429,
              status: "RESOURCE_EXHAUSTED",
              message: "quota",
              details: [{ "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay: "1s" }],
            },
          },
          429,
        ),
      )
      .mockResolvedValueOnce(jsonResponse({ error: { code: 503, status: "UNAVAILABLE", message: "overloaded" } }, 503))
      .mockResolvedValueOnce(ok('{"titleFa":"ب","score":3}'));
    const { object } = await make(fetchMock).generateObject({ schema, name: "t", system: "s", prompt: "p" });
    expect(object.score).toBe(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry an invalid API key and maps it to AUTH", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        {
          error: {
            code: 400,
            status: "INVALID_ARGUMENT",
            message: "API key not valid.",
            details: [{ "@type": "type.googleapis.com/google.rpc.ErrorInfo", reason: "API_KEY_INVALID" }],
          },
        },
        400,
      ),
    );
    const err = await make(fetchMock)
      .generateText({ system: "s", prompt: "p" })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiError);
    expect(err).toMatchObject({ code: "AUTH", retryable: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("maps safety blocks and truncation", async () => {
    const blocked = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse({ promptFeedback: { blockReason: "SAFETY" } }));
    await expect(make(blocked).generateText({ system: "s", prompt: "p" })).rejects.toMatchObject({ code: "BLOCKED" });

    const truncated = vi.fn<typeof fetch>().mockResolvedValue(ok('{"titleFa":', { finishReason: "MAX_TOKENS" }));
    await expect(make(truncated).generateText({ system: "s", prompt: "p" })).rejects.toMatchObject({
      code: "TRUNCATED",
    });
  });

  it("times out slow requests and reports TIMEOUT", async () => {
    const hang: typeof fetch = (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
      });
    const provider = new GeminiProvider({
      apiKey: "k",
      model: "gemini-flash-latest",
      baseUrl: "https://x",
      timeoutMs: 50,
      fetch: hang,
      retry: { attempts: 1 },
    });
    await expect(provider.generateText({ system: "s", prompt: "p" })).rejects.toMatchObject({ code: "TIMEOUT" });
  });

  it("streams text from SSE chunks", async () => {
    const sse =
      'data: {"candidates":[{"content":{"parts":[{"text":"سلام "}]}}]}\r\n\r\n' +
      'data: {"candidates":[{"content":{"parts":[{"text":"دنیا"}]},"finishReason":"STOP"}]}\r\n\r\n';
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(sse, { status: 200 }));
    let out = "";
    for await (const c of make(fetchMock).streamText({ system: "s", prompt: "p" })) out += c;
    expect(out).toBe("سلام دنیا");
    expect(String(fetchMock.mock.calls[0]![0])).toContain(":streamGenerateContent?alt=sse");
  });

  it("maps assistant turns to the Gemini 'model' role", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(ok("hi"));
    await make(fetchMock).generateText({
      system: "s",
      prompt: [
        { role: "user", content: "a" },
        { role: "assistant", content: "b" },
        { role: "user", content: "c" },
      ],
    });
    const body = JSON.parse(String(fetchMock.mock.calls[0]![1]!.body));
    expect(body.contents.map((c: { role: string }) => c.role)).toEqual(["user", "model", "user"]);
  });
});
