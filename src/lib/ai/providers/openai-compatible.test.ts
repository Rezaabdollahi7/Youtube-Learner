import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { OpenAICompatibleProvider } from "./openai-compatible";

const schema = z.object({ word: z.string().min(1), n: z.number().int() });

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const completion = (content: string, finish = "stop") =>
  json({ choices: [{ message: { content, refusal: null }, finish_reason: finish }], usage: { prompt_tokens: 3, completion_tokens: 2 } });

function make(fetchImpl: typeof fetch, structuredOutput: "json_schema" | "json_object" = "json_schema") {
  return new OpenAICompatibleProvider({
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
});
