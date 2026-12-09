import type { AiProvider as Row, PrismaClient } from "@prisma/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/config/env";
import { encryptSecret } from "@/lib/crypto/secret-box";
import { AiError } from "./errors";
import { FallbackProvider } from "./fallback";
import { buildChain, isAllowedKeyEnv, loadChainConfig, resolveApiKey } from "./registry";

const SECRET = "test-auth-secret-0123456789abcdef";

const row = (over: Partial<Row>): Row => ({
  id: "p1",
  name: "Provider",
  baseUrl: "https://api.example.test/v1",
  model: "m",
  apiKeyEncrypted: null,
  apiKeyEnv: null,
  enabled: true,
  priority: 0,
  timeoutMs: 60_000,
  structuredOutput: "json_schema",
  maxConcurrent: 3,
  maxAttempts: 3,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...over,
});

const dbWith = (rows: Row[]) => ({ aiProvider: { findMany: vi.fn(async () => rows) } }) as unknown as PrismaClient;

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "postgres://x");
  vi.stubEnv("AUTH_SECRET", SECRET);
  vi.stubEnv("AI_KEYS_SECRET", "");
  vi.stubEnv("AI_API_KEY", "");
  vi.stubEnv("AI_BASE_URL", "");
  vi.stubEnv("AI_MODEL", "");
  resetEnvCache();
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

describe("resolveApiKey", () => {
  it("decrypts a stored key", () => {
    expect(resolveApiKey(row({ apiKeyEncrypted: encryptSecret("sk-1", SECRET) }))).toEqual({ ok: true, apiKey: "sk-1", source: "stored" });
  });

  it("reports a key that cannot be decrypted (secret changed)", () => {
    expect(resolveApiKey(row({ apiKeyEncrypted: encryptSecret("sk-1", "another-secret-0123456789") }))).toEqual({ ok: false, reason: "unreadable" });
  });

  it("reads an allowed environment variable, and only that", () => {
    vi.stubEnv("TOKENHARBOR_API_KEY", "th-key");
    expect(resolveApiKey(row({ apiKeyEnv: "TOKENHARBOR_API_KEY" }))).toEqual({ ok: true, apiKey: "th-key", source: "env" });
    expect(resolveApiKey(row({ apiKeyEnv: "HMS_API_KEY" }))).toEqual({ ok: false, reason: "env-unset" });
    vi.stubEnv("SUPADATA_API_KEY", "not-for-ai");
    expect(resolveApiKey(row({ apiKeyEnv: "SUPADATA_API_KEY" }))).toEqual({ ok: false, reason: "missing" });
  });

  it("allows only *_API_KEY names that are not the app's other keys", () => {
    expect(isAllowedKeyEnv("HMS_API_KEY")).toBe(true);
    expect(isAllowedKeyEnv("AI_API_KEY")).toBe(true);
    for (const bad of ["DATABASE_URL", "AUTH_SECRET", "YOUTUBE_API_KEY", "SUPADATA_API_KEY", "hms_api_key", "PATH"]) expect(isAllowedKeyEnv(bad)).toBe(false);
  });
});

describe("loadChainConfig", () => {
  it("uses enabled managed providers in order and reports unusable ones", async () => {
    vi.stubEnv("A_API_KEY", "a");
    const cfg = await loadChainConfig(dbWith([row({ id: "a", name: "A", apiKeyEnv: "A_API_KEY" }), row({ id: "b", name: "B", apiKeyEnv: "B_API_KEY" })]));
    expect(cfg.source).toBe("manager");
    expect(cfg.specs.map((s) => s.name)).toEqual(["A"]);
    expect(cfg.skipped).toEqual([{ name: "B", reason: "env-unset" }]);
  });

  it("falls back to the .env provider (FreeModel defaults) when no managed provider is usable", async () => {
    vi.stubEnv("AI_API_KEY", "fm_test");
    resetEnvCache();
    const cfg = await loadChainConfig(dbWith([]));
    expect(cfg.source).toBe("env");
    expect(cfg.specs[0]).toMatchObject({ key: "env", baseUrl: "https://freemodel.in/v1", model: "deepseek-v4.1-flash-1017", apiKey: "fm_test" });
  });

  it("reports nothing configured", async () => {
    const cfg = await loadChainConfig(dbWith([]));
    expect(cfg.source).toBe("none");
    expect(() => buildChain(cfg)).toThrow(AiError);
  });
});

describe("buildChain", () => {
  it("builds a fallback chain and reuses provider instances while the config is unchanged", async () => {
    vi.stubEnv("A_API_KEY", "a");
    vi.stubEnv("B_API_KEY", "b");
    const rows = [row({ id: "a", name: "A", model: "ma", apiKeyEnv: "A_API_KEY" }), row({ id: "b", name: "B", model: "mb", apiKeyEnv: "B_API_KEY", priority: 1 })];
    const chain = buildChain(await loadChainConfig(dbWith(rows)));
    expect(chain).toBeInstanceOf(FallbackProvider);
    expect(chain.model).toBe("A/ma");

    const members = (c: unknown) => (c as { members: { provider: unknown }[] }).members.map((m) => m.provider);
    const again = buildChain(await loadChainConfig(dbWith(rows)));
    expect(members(again)).toEqual(members(chain));
    expect(members(again)[0]).toBe(members(chain)[0]);

    const changed = buildChain(await loadChainConfig(dbWith([{ ...rows[0]!, model: "ma2" }, rows[1]!])));
    expect(members(changed)[0]).not.toBe(members(chain)[0]);
    expect(members(changed)[1]).toBe(members(chain)[1]);
  });
});
