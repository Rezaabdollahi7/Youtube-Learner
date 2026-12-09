import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

const load = () => import("./index");

describe("getAiProvider", () => {
  it("defaults to the OpenAI-compatible adapter on FreeModel / DeepSeek", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://x");
    vi.stubEnv("AI_PROVIDER", "");
    vi.stubEnv("AI_API_KEY", "fm_test");
    vi.stubEnv("AI_MODEL", "");
    vi.stubEnv("AI_BASE_URL", "");
    const p = (await load()).getAiProvider();
    expect(p.id).toBe("openai-compatible");
    expect(p.model).toBe("deepseek-v4.1-flash-1017");
  });

  it("switches to Gemini through configuration only", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://x");
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "k");
    vi.stubEnv("GEMINI_MODEL", "");
    const p = (await load()).getAiProvider();
    expect(p.id).toBe("gemini");
    expect(p.model).toBe("gemini-flash-latest");
  });

  it("reports not configured when the key is missing", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://x");
    vi.stubEnv("AI_PROVIDER", "openai-compatible");
    vi.stubEnv("AI_API_KEY", "");
    expect((await load()).isAiConfigured()).toBe(false);
  });
});
