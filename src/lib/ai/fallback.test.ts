import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { AiError } from "./errors";
import { Cooldowns, FallbackProvider, type ChainMember } from "./fallback";
import type { AiProvider } from "./types";

type Behaviour = { object?: unknown; error?: AiError | Error; chunks?: string[]; streamError?: AiError };

function member(key: string, b: Behaviour): ChainMember & { calls: number } {
  const m = {
    key,
    name: key.toUpperCase(),
    calls: 0,
    provider: {
      id: "openai-compatible",
      model: `${key}-model`,
      async generateObject() {
        m.calls++;
        if (b.error) throw b.error;
        return { object: b.object, usage: {} };
      },
      async generateText() {
        m.calls++;
        if (b.error) throw b.error;
        return { text: String(b.object), usage: {} };
      },
      async *streamText() {
        m.calls++;
        for (const c of b.chunks ?? []) yield c;
        if (b.streamError) throw b.streamError;
      },
    } as AiProvider,
  };
  return m;
}

const obj = { name: "x", system: "s", prompt: "p", schema: z.object({ a: z.number() }) };
const collect = async (it: AsyncIterable<string>) => {
  let s = "";
  for await (const c of it) s += c;
  return s;
};

describe("FallbackProvider", () => {
  it("uses the first provider when it works and reports its model", async () => {
    const a = member("a", { object: { a: 1 } });
    const b = member("b", { object: { a: 2 } });
    const chain = new FallbackProvider([a, b]);
    expect((await chain.generateObject(obj)).object).toEqual({ a: 1 });
    expect(b.calls).toBe(0);
    expect(chain.model).toBe("A/a-model");
  });

  it("falls back on a provider failure, once, and records both models only if both answered", async () => {
    const a = member("a", { error: new AiError("UPSTREAM", "down") });
    const b = member("b", { object: { a: 2 } });
    const onFallback = vi.fn();
    const chain = new FallbackProvider([a, b], { onFallback });
    expect((await chain.generateObject(obj)).object).toEqual({ a: 2 });
    expect(a.calls).toBe(1);
    expect(b.calls).toBe(1);
    expect(onFallback).toHaveBeenCalledWith("A", "B", expect.any(AiError));
    expect(chain.model).toBe("B/b-model");
  });

  it("skips a cooled-down provider on the next call, and tries it again after the cooldown", async () => {
    let now = 0;
    const cooldowns = new Cooldowns(60_000, () => now);
    const a = member("a", { error: new AiError("RATE_LIMITED", "429") });
    const b = member("b", { object: { a: 2 } });
    const chain = new FallbackProvider([a, b], { cooldowns });
    await chain.generateObject(obj);
    await chain.generateObject(obj);
    expect(a.calls).toBe(1); // second call went straight to B
    now = 61_000;
    await chain.generateObject(obj);
    expect(a.calls).toBe(2);
  });

  it("does not cool down a provider for a request-specific failure", async () => {
    const cooldowns = new Cooldowns();
    const a = member("a", { error: new AiError("INVALID_OUTPUT", "bad json") });
    const b = member("b", { object: { a: 2 } });
    await new FallbackProvider([a, b], { cooldowns }).generateObject(obj);
    expect(cooldowns.active("a")).toBe(false);
  });

  it("combines errors when every provider fails, keeping a retryable code if any", async () => {
    const a = member("a", { error: new AiError("AUTH", "bad key") });
    const b = member("b", { error: new AiError("TIMEOUT", "slow") });
    const err = await new FallbackProvider([a, b]).generateText({ system: "s", prompt: "p" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).code).toBe("TIMEOUT");
    expect((err as AiError).message).toMatch(/A: AUTH bad key \| B: TIMEOUT slow/);
  });

  it("does not fall back on programming errors or caller aborts", async () => {
    const a = member("a", { error: new TypeError("bug") });
    const b = member("b", { object: { a: 2 } });
    await expect(new FallbackProvider([a, b]).generateObject(obj)).rejects.toThrow("bug");
    expect(b.calls).toBe(0);

    const ctl = new AbortController();
    ctl.abort();
    const c = member("c", { error: new AiError("UPSTREAM", "x") });
    await expect(new FallbackProvider([c, b]).generateObject({ ...obj, signal: ctl.signal })).rejects.toThrow("x");
    expect(b.calls).toBe(0);
  });

  it("falls back for a stream only before anything was shown", async () => {
    const a = member("a", { chunks: [], streamError: new AiError("RATE_LIMITED", "busy") });
    const b = member("b", { chunks: ["سلام", " دنیا"] });
    expect(await collect(new FallbackProvider([a, b]).streamText({ system: "s", prompt: "p" }))).toBe("سلام دنیا");

    const half = member("h", { chunks: ["part"], streamError: new AiError("UPSTREAM", "dropped") });
    const c = member("c", { chunks: ["full"] });
    await expect(collect(new FallbackProvider([half, c]).streamText({ system: "s", prompt: "p" }))).rejects.toThrow("dropped");
    expect(c.calls).toBe(0);
  });

  it("needs at least one provider", () => {
    expect(() => new FallbackProvider([])).toThrow(AiError);
  });
});
