import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { OpenAICompatibleProvider } from "./openai-compatible";

const schema = z.object({ word: z.string().min(1), n: z.number().int() });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const completion = (content: string, finish = "stop") =>
  json({ choices: [{ message: { content, refusal: null }, finish_reason: finish }], usage: { prompt_tokens: 3, completion_tokens: 2 } });

function make(fetchImpl: typeof fetch, structuredOutput: "json_schema" | "json_object" = "json_schema", maxConcurrent?: number) {
  return new OpenAICompatibleProvider({
    maxConcurrent,
    apiKey: "fm_test",
    model: "deepseek-v4.1-flash-1017",
    baseUrl: "https://freemodel.in/v1/",
    structuredOutput,
    timeoutMs: 5_000,
    fetch: fetchImpl,
    retry: { attempts: 3, sleep: async () => {} },
  });
}

describe("OpenAICompatibleProvider", () => {
  it("requires a key", () => {
    expect(
      () => new OpenAICompatibleProvider({ apiKey: "", model: "m", baseUrl: "https://x", timeoutMs: 1 }),
    ).toThrowError(expect.objectContaining({ code: "NOT_CONFIGURED" }));
  });

  it("sends bearer auth, the model and a json_schema response_format; validates the reply", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(completion('{"word":"سلام","n":7}'));
    const { object, usage } = await make(f).generateObject({ schema, name: "t", system: "sys", prompt: "p" });
    expect(object).toEqual({ word: "سلام", n: 7 });
    expect(usage).toEqual({ inputTokens: 3, outputTokens: 2 });
    const [url, init] = f.mock.calls[0]!;
    expect(url).toBe("https://freemodel.in/v1/chat/completions");
    expect((init!.headers as Record<string, string>).authorization).toBe("Bearer fm_test");
    const body = JSON.parse(String(init!.body));
    expect(body.model).toBe("deepseek-v4.1-flash-1017");
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.schema.properties.n.type).toBe("integer");
  });

  it("json_object mode puts the schema in the system prompt", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(completion('{"word":"a","n":1}'));
    await make(f, "json_object").generateObject({ schema, name: "t", system: "sys", prompt: "p" });
    const body = JSON.parse(String(f.mock.calls[0]![1]!.body));
    expect(body.response_format).toEqual({ type: "json_object" });
    expect(body.messages[0].content).toContain('"required"');
  });

  it("falls back to json_object when json_schema is rejected, and remembers it", async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ error: { message: "response_format json_schema is not supported" } }, 400))
      .mockResolvedValueOnce(completion('{"word":"a","n":1}'))
      .mockResolvedValueOnce(completion('{"word":"b","n":2}'));
    const p = make(f);
    await p.generateObject({ schema, name: "t", system: "s", prompt: "p" });
    await p.generateObject({ schema, name: "t", system: "s", prompt: "p" });
    const modes = f.mock.calls.map((c) => JSON.parse(String(c[1]!.body)).response_format.type);
    expect(modes).toEqual(["json_schema", "json_object", "json_object"]);
  });

  it("tolerates fenced JSON and repairs invalid output once", async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(completion('```json\n{"word":"","n":1}\n```'))
      .mockResolvedValueOnce(completion('```json\n{"word":"ok","n":1}\n```'));
    const { object } = await make(f).generateObject({ schema, name: "t", system: "s", prompt: "p" });
    expect(object.word).toBe("ok");
  });

  it("survives a reply cut short with finish_reason stop (second repair round)", async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(completion('{"word":"cut'))
      .mockResolvedValueOnce(completion('{"word":"also cut'))
      .mockResolvedValueOnce(completion('{"word":"whole","n":3}'));
    const { object } = await make(f).generateObject({ schema, name: "t", system: "s", prompt: "p" });
    expect(object).toEqual({ word: "whole", n: 3 });
    expect(f).toHaveBeenCalledTimes(3);
  });

  it("reports an error sent inside a 200 stream instead of an empty completion", async () => {
    const sse = 'data: {"error":{"message":"Too many requests running at the same time","code":429}}\n\ndata: [DONE]\n\n';
    const f = vi.fn<typeof fetch>().mockImplementation(async () => new Response(sse, { headers: { "content-type": "text/event-stream" } }));
    await expect(make(f).generateText({ system: "s", prompt: "p" })).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("maps 401 to AUTH without retrying, retries 429", async () => {
    const auth = vi.fn<typeof fetch>().mockResolvedValue(json({ error: { message: "bad key" } }, 401));
    await expect(make(auth).generateText({ system: "s", prompt: "p" })).rejects.toMatchObject({ code: "AUTH" });
    expect(auth).toHaveBeenCalledTimes(1);

    const limited = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ error: { message: "slow down" } }, 429))
      .mockResolvedValueOnce(completion("hi"));
    await expect(make(limited).generateText({ system: "s", prompt: "p" })).resolves.toMatchObject({ text: "hi" });
  });

  it("maps truncation", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(completion('{"word":', "length"));
    await expect(make(f).generateText({ system: "s", prompt: "p" })).rejects.toMatchObject({ code: "TRUNCATED" });
  });

  it("retries a structured reply that hit the token limit once, with twice the budget", async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(completion('{"word":', "length"))
      .mockResolvedValueOnce(completion('{"word":"سلام","n":7}'));
    const { object } = await make(f).generateObject({ schema, name: "t", system: "s", prompt: "p", maxOutputTokens: 4_000 });
    expect(object).toEqual({ word: "سلام", n: 7 });
    const budgets = f.mock.calls.map((c) => JSON.parse(String(c[1]!.body)).max_tokens);
    expect(budgets).toEqual([4_000, 8_000]);

    const always = vi.fn<typeof fetch>().mockImplementation(async () => completion('{"word":', "length"));
    await expect(
      make(always).generateObject({ schema, name: "video_vocabulary", system: "s", prompt: "p", maxOutputTokens: 4_000 }),
    ).rejects.toMatchObject({ code: "TRUNCATED", message: expect.stringContaining('"video_vocabulary"') });
    expect(always).toHaveBeenCalledTimes(2); // TRUNCATED is not retried beyond the one bigger attempt
  });

  it("requests structured output as a stream and assembles it (gateways cut long silent requests)", async () => {
    const sse =
      'data: {"choices":[{"delta":{"content":"{\\"word\\":"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"\\"سلام\\",\\"n\\":7}"},"finish_reason":"stop"}],"usage":{"prompt_tokens":5,"completion_tokens":4}}\n\n' +
      "data: [DONE]\n\n";
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response(sse, { headers: { "content-type": "text/event-stream" } }));
    const { object, usage } = await make(f).generateObject({ schema, name: "t", system: "s", prompt: "p" });
    expect(object).toEqual({ word: "سلام", n: 7 });
    expect(usage).toEqual({ inputTokens: 5, outputTokens: 4 });
    expect(JSON.parse(String(f.mock.calls[0]![1]!.body)).stream).toBe(true);
  });

  it("maps a streamed truncation", async () => {
    const sse = 'data: {"choices":[{"delta":{"content":"{\\"word\\":"},"finish_reason":"length"}]}\n\ndata: [DONE]\n\n';
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response(sse, { headers: { "content-type": "text/event-stream" } }));
    await expect(make(f).generateText({ system: "s", prompt: "p" })).rejects.toMatchObject({ code: "TRUNCATED" });
  });

  it("retries a stream that is dropped mid-reply (no finish_reason, no [DONE]) instead of repairing it", async () => {
    const event = (o: unknown) => `data: ${JSON.stringify(o)}\n\n`;
    const dropped = () =>
      new Response(event({ choices: [{ delta: { content: '{"word":"سل' } }] }), { headers: { "content-type": "text/event-stream" } });
    const whole = () =>
      new Response(event({ choices: [{ delta: { content: '{"word":"سلام","n":7}' }, finish_reason: "stop" }] }) + "data: [DONE]\n\n", {
        headers: { "content-type": "text/event-stream" },
      });
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(dropped()).mockResolvedValueOnce(whole());
    const { object } = await make(f).generateObject({ schema, name: "t", system: "s", prompt: "p" });
    expect(object).toEqual({ word: "سلام", n: 7 });
    expect(f).toHaveBeenCalledTimes(2);
    // The retry is the same request, not a repair carrying the broken half reply.
    expect(JSON.parse(String(f.mock.calls[1]![1]!.body)).messages).toHaveLength(2);

    const always = vi.fn<typeof fetch>().mockImplementation(async () => dropped());
    await expect(make(always).generateText({ system: "s", prompt: "p" })).rejects.toMatchObject({
      code: "UPSTREAM",
      message: expect.stringContaining("Stream ended before the model finished"),
    });
  });

  it("treats an HTML page served with status 200 as a retryable upstream error", async () => {
    const html = () => new Response("<html><body>504 Gateway Time-out</body></html>", { headers: { "content-type": "text/html; charset=UTF-8" } });
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(html()).mockResolvedValueOnce(completion("hi"));
    await expect(make(f).generateText({ system: "s", prompt: "p" })).resolves.toMatchObject({ text: "hi" });
    expect(f).toHaveBeenCalledTimes(2);

    const always = vi.fn<typeof fetch>().mockImplementation(async () => html());
    await expect(make(always).generateText({ system: "s", prompt: "p" })).rejects.toMatchObject({ code: "UPSTREAM" });
  });

  it("streams answer content and ignores reasoning deltas", async () => {
    const sse =
      'data: {"choices":[{"delta":{"reasoning_content":"thinking"}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"سلام "}}]}\n\n' +
      'data: {"choices":[{"delta":{"content":"دنیا"}}]}\n\n' +
      "data: [DONE]\n\n";
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response(sse));
    let out = "";
    for await (const c of make(f).streamText({ system: "s", prompt: "p" })) out += c;
    expect(out).toBe("سلام دنیا");
  });

  it("retries a stream that fails before any text (e.g. 429), but not one that already produced text", async () => {
    const sse = (...parts: string[]) =>
      new Response(parts.map((p) => `data: {"choices":[{"delta":{"content":"${p}"}}]}\n\n`).join("") + "data: [DONE]\n\n", {
        headers: { "content-type": "text/event-stream" },
      });
    const f = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ error: { message: "max 3" } }, 429)).mockResolvedValueOnce(sse("ok"));
    let out = "";
    for await (const c of make(f).streamText({ system: "s", prompt: "p" })) out += c;
    expect(out).toBe("ok");
    expect(f).toHaveBeenCalledTimes(2);

    const broken = new Response('data: {"choices":[{"delta":{"content":"part"}}]}\n\ndata: {not json\n\n', {
      headers: { "content-type": "text/event-stream" },
    });
    const g = vi.fn<typeof fetch>().mockResolvedValueOnce(broken).mockResolvedValueOnce(sse("never"));
    const seen: string[] = [];
    await expect(
      (async () => {
        for await (const c of make(g).streamText({ system: "s", prompt: "p" })) seen.push(c);
      })(),
    ).rejects.toMatchObject({ code: "UPSTREAM" });
    expect(seen).toEqual(["part"]);
    expect(g).toHaveBeenCalledTimes(1);
  });

  it("keeps at most maxConcurrent requests in flight", async () => {
    let inFlight = 0;
    let peak = 0;
    const f = vi.fn<typeof fetch>().mockImplementation(async () => {
      peak = Math.max(peak, ++inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      return completion("x");
    });
    const p = make(f, "json_schema", 2);
    await Promise.all(Array.from({ length: 5 }, () => p.generateText({ system: "s", prompt: "p" })));
    expect(f).toHaveBeenCalledTimes(5);
    expect(peak).toBe(2);
  });
});

describe("OpenAICompatibleProvider: observability", () => {
  const sse = (...events: unknown[]) =>
    new Response(events.map((e) => `data: ${typeof e === "string" ? e : JSON.stringify(e)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });

  it("reports every HTTP attempt, including retried failures, with its purpose", async () => {
    const onCall = vi.fn();
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ error: { message: "slow down" } }, 429))
      .mockResolvedValueOnce(completion('{"word":"a","n":1}'));
    const p = new OpenAICompatibleProvider({ apiKey: "k", model: "m", baseUrl: "https://x/v1", timeoutMs: 5_000, fetch: f, onCall, retry: { attempts: 3, sleep: async () => {} } });
    await p.generateObject({ schema, name: "video_document", system: "s", prompt: "p" });
    expect(onCall.mock.calls.map(([e]) => [e.operation, e.purpose, e.ok, e.error?.code])).toEqual([
      ["complete", "video_document", false, "RATE_LIMITED"],
      ["complete", "video_document", true, undefined],
    ]);
  });

  it("reports streams with time to first token, and the served model of completions", async () => {
    const onCall = vi.fn();
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(sse({ model: "served-x", choices: [{ delta: { content: "سل" } }] }, { choices: [{ delta: { content: "ام" }, finish_reason: "stop" }] }, "[DONE]"))
      .mockResolvedValueOnce(sse({ choices: [{ delta: { content: "hi" } }] }, "[DONE]"));
    const p = new OpenAICompatibleProvider({ apiKey: "k", model: "m", baseUrl: "https://x/v1", timeoutMs: 5_000, fetch: f, onCall });
    expect(await p.generateText({ system: "s", prompt: "p" })).toMatchObject({ text: "سلام", servedModel: "served-x" });
    let out = "";
    for await (const c of p.streamText({ system: "s", prompt: "p", purpose: "chat" })) out += c;
    expect(out).toBe("hi");
    const stream = onCall.mock.calls.at(-1)![0];
    expect(stream).toMatchObject({ operation: "stream", purpose: "chat", ok: true });
    expect(stream.firstTokenMs).toBeGreaterThanOrEqual(0);
  });

  it("scrubs the key from error messages and lists models", async () => {
    const f = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(json({ error: { message: "bad key sk-abcdef123" } }, 401))
      .mockResolvedValueOnce(json({ data: [{ id: "a" }, { id: "m" }] }))
      .mockResolvedValueOnce(new Response("not here", { status: 404 }));
    const p = new OpenAICompatibleProvider({ apiKey: "sk-abcdef123", model: "m", baseUrl: "https://x/v1", timeoutMs: 5_000, fetch: f, retry: { attempts: 1 } });
    const err = (await p.generateText({ system: "s", prompt: "p" }).then(() => null, (e: unknown) => e)) as Error;
    expect(err.message).toContain("[redacted]");
    expect(err.message).not.toContain("sk-abcdef123");
    expect(await p.listModels()).toEqual(["a", "m"]);
    expect(await p.listModels()).toBeNull();
  });
});
