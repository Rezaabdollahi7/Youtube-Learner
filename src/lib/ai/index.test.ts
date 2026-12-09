import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

async function load() {
  return import("./index");
}

describe("getAiProvider", () => {
  it("returns the Gemini adapter with the configured model", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://x");
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "k");
    vi.stubEnv("GEMINI_MODEL", "gemini-flash-latest");
    const { getAiProvider } = await load();
    const p = getAiProvider();
    expect(p.id).toBe("gemini");
    expect(p.model).toBe("gemini-flash-latest");
  });

  it("defaults GEMINI_MODEL to gemini-flash-latest when empty", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://x");
    vi.stubEnv("GEMINI_API_KEY", "k");
    vi.stubEnv("GEMINI_MODEL", "");
    const { getAiProvider } = await load();
    expect(getAiProvider().model).toBe("gemini-flash-latest");
  });

  it("switches adapters through configuration only", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://x");
    vi.stubEnv("AI_PROVIDER", "openai-compatible");
    vi.stubEnv("OPENAI_API_KEY", "k");
    vi.stubEnv("OPENAI_MODEL", "gpt-x");
    const { getAiProvider } = await load();
    expect(getAiProvider().id).toBe("openai-compatible");
  });

  it("reports not configured when the key is missing", async () => {
    vi.stubEnv("DATABASE_URL", "postgres://x");
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "");
    const { isAiConfigured } = await load();
    expect(isAiConfigured()).toBe(false);
  });
});
