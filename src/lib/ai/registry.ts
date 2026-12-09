import "server-only";
import { createHash } from "node:crypto";
import type { AiProvider as AiProviderRow, PrismaClient } from "@prisma/client";
import { env } from "@/config/env";
import { decryptSecret } from "@/lib/crypto/secret-box";
import { AiError } from "./errors";
import { Cooldowns, FallbackProvider, type ChainMember } from "./fallback";
import { OpenAICompatibleProvider, type StructuredOutputMode } from "./providers/openai-compatible";
import type { AiCallEvent, AiProvider } from "./types";

/**
 * Turns configuration into providers. Two sources, never mixed:
 *  - the AI provider manager (database rows, /settings/ai): every enabled row, in priority order;
 *  - otherwise the ".env provider" (AI_BASE_URL / AI_API_KEY / AI_MODEL), so a fresh install
 *    works before anything is configured in the UI.
 * Business logic never sees any of this: it gets one AiProvider (a fallback chain).
 */

/** Everything needed to build one concrete provider. Contains the key: server-only. */
export interface ProviderSpec {
  /** Row id, or "env" for the .env provider. */
  key: string;
  providerId: string | null;
  name: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  timeoutMs: number;
  structuredOutput: StructuredOutputMode;
  maxConcurrent: number;
  maxAttempts: number;
}

export const ENV_PROVIDER_KEY = "env";
export const ENV_PROVIDER_NAME = ".env (AI_BASE_URL)";

/** Variables a provider may read its key from: *_API_KEY, except the app's non-AI keys. */
export const KEY_ENV_PATTERN = /^[A-Z][A-Z0-9_]{0,62}_API_KEY$/;
const NON_AI_KEYS = new Set(["SUPADATA_API_KEY", "YOUTUBE_API_KEY"]);
export const isAllowedKeyEnv = (name: string) => KEY_ENV_PATTERN.test(name) && !NON_AI_KEYS.has(name);

export function keysSecret(): string {
  const e = env();
  return e.AI_KEYS_SECRET ?? e.AUTH_SECRET ?? "";
}

export type KeyStatus = { ok: true; apiKey: string; source: "stored" | "env" } | { ok: false; reason: "missing" | "unreadable" | "env-unset" };

/** Resolves a row's key: decrypted from the database, or read from the named variable. */
export function resolveApiKey(row: Pick<AiProviderRow, "apiKeyEncrypted" | "apiKeyEnv">): KeyStatus {
  if (row.apiKeyEncrypted) {
    try {
      return { ok: true, apiKey: decryptSecret(row.apiKeyEncrypted, keysSecret()), source: "stored" };
    } catch {
      return { ok: false, reason: "unreadable" };
    }
  }
  if (row.apiKeyEnv && isAllowedKeyEnv(row.apiKeyEnv)) {
    const v = process.env[row.apiKeyEnv]?.trim();
    return v ? { ok: true, apiKey: v, source: "env" } : { ok: false, reason: "env-unset" };
  }
  return { ok: false, reason: "missing" };
}

export function specFromRow(row: AiProviderRow, apiKey: string): ProviderSpec {
  return {
    key: row.id,
    providerId: row.id,
    name: row.name,
    baseUrl: row.baseUrl,
    model: row.model,
    apiKey,
    timeoutMs: row.timeoutMs,
    structuredOutput: row.structuredOutput === "json_object" ? "json_object" : "json_schema",
    maxConcurrent: row.maxConcurrent,
    maxAttempts: row.maxAttempts,
  };
}

/** The .env provider, or null when AI_API_KEY is not set. */
export function envProviderSpec(): ProviderSpec | null {
  const e = env();
  if (!e.AI_API_KEY) return null;
  return {
    key: ENV_PROVIDER_KEY,
    providerId: null,
    name: ENV_PROVIDER_NAME,
    baseUrl: e.AI_BASE_URL,
    model: e.AI_MODEL,
    apiKey: e.AI_API_KEY,
    timeoutMs: e.AI_TIMEOUT_MS,
    structuredOutput: e.AI_STRUCTURED_OUTPUT,
    maxConcurrent: e.AI_MAX_CONCURRENCY,
    maxAttempts: 4,
  };
}

export interface ChainConfig {
  source: "manager" | "env" | "none";
  specs: ProviderSpec[];
  /** Enabled rows that cannot be used, with why (shown in the manager). */
  skipped: { name: string; reason: string }[];
}

export async function loadChainConfig(db: PrismaClient): Promise<ChainConfig> {
  const rows = await db.aiProvider.findMany({ where: { enabled: true }, orderBy: [{ priority: "asc" }, { createdAt: "asc" }] });
  const specs: ProviderSpec[] = [];
  const skipped: ChainConfig["skipped"] = [];
  for (const row of rows) {
    const key = resolveApiKey(row);
    if (key.ok) specs.push(specFromRow(row, key.apiKey));
    else skipped.push({ name: row.name, reason: key.reason });
  }
  if (specs.length) return { source: "manager", specs, skipped };
  const fromEnv = envProviderSpec();
  return fromEnv ? { source: "env", specs: [fromEnv], skipped } : { source: "none", specs: [], skipped };
}

/**
 * Concrete providers are reused while their configuration is unchanged, so the per-provider
 * concurrency limit holds across analyses and chats in this process.
 */
const instances = new Map<string, { fingerprint: string; provider: OpenAICompatibleProvider }>();

const fingerprint = (s: ProviderSpec) =>
  createHash("sha256")
    .update(JSON.stringify([s.baseUrl, s.model, s.apiKey, s.timeoutMs, s.structuredOutput, s.maxConcurrent, s.maxAttempts]))
    .digest("hex");

export type CallObserver = (spec: ProviderSpec, event: AiCallEvent) => void;

/** A fresh, uncached provider for one spec (tests and the comparison suite use this). */
export function createProvider(
  spec: ProviderSpec,
  overrides: { maxAttempts?: number; maxConcurrent?: number; onCall?: (e: AiCallEvent) => void } = {},
): OpenAICompatibleProvider {
  return new OpenAICompatibleProvider({
    apiKey: spec.apiKey,
    model: spec.model,
    baseUrl: spec.baseUrl,
    structuredOutput: spec.structuredOutput,
    timeoutMs: spec.timeoutMs,
    maxConcurrent: overrides.maxConcurrent ?? spec.maxConcurrent,
    retry: { attempts: overrides.maxAttempts ?? spec.maxAttempts },
    onCall: overrides.onCall,
  });
}

function sharedProvider(spec: ProviderSpec, observer?: CallObserver): OpenAICompatibleProvider {
  const fp = fingerprint(spec);
  const hit = instances.get(spec.key);
  if (hit?.fingerprint === fp) return hit.provider;
  const provider = createProvider(spec, { onCall: observer && ((e) => observer(spec, e)) });
  instances.set(spec.key, { fingerprint: fp, provider });
  return provider;
}

const cooldowns = new Cooldowns();

/** One AiProvider for a unit of work (an analysis, a chat answer): the configured chain. */
export function buildChain(config: ChainConfig, observer?: CallObserver): AiProvider {
  if (!config.specs.length) {
    throw new AiError(
      "NOT_CONFIGURED",
      config.skipped.length
        ? `No usable AI provider: ${config.skipped.map((s) => `${s.name} (${s.reason})`).join(", ")}`
        : "No AI provider configured: add one in Settings → AI providers, or set AI_API_KEY",
    );
  }
  const members: ChainMember[] = config.specs.map((s) => ({ key: s.key, name: s.name, provider: sharedProvider(s, observer) }));
  return new FallbackProvider(members, {
    cooldowns,
    onFallback: (from, to, err) => console.warn(`[ai] ${from} failed (${err.code}): falling back to ${to}`),
  });
}
