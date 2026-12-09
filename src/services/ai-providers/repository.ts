import "server-only";
import { Prisma, type AiProvider as AiProviderRow, type PrismaClient } from "@prisma/client";
import { z } from "zod";
import { env } from "@/config/env";
import { encryptSecret } from "@/lib/crypto/secret-box";
import {
  ENV_PROVIDER_KEY,
  ENV_PROVIDER_NAME,
  envProviderSpec,
  isAllowedKeyEnv,
  keysSecret,
  loadChainConfig,
  resolveApiKey,
  specFromRow,
  type ProviderSpec,
} from "@/lib/ai/registry";
import { AppError } from "@/lib/errors";

/**
 * AI provider manager storage. Keys are encrypted before they reach the database and never
 * leave the server: DTOs carry only where the key comes from.
 */

export interface AiProviderDto {
  id: string;
  name: string;
  baseUrl: string;
  model: string;
  enabled: boolean;
  priority: number;
  timeoutMs: number;
  structuredOutput: "json_schema" | "json_object";
  maxConcurrent: number;
  maxAttempts: number;
  /** Where the key comes from; the key itself is never included. */
  keySource: "stored" | "env" | "none";
  apiKeyEnv: string | null;
  /** Whether the key can be used right now. */
  keyStatus: "ok" | "missing" | "unreadable" | "env-unset";
  updatedAt: string;
}

export interface EnvProviderDto {
  id: typeof ENV_PROVIDER_KEY;
  name: string;
  baseUrl: string;
  model: string;
  configured: boolean;
  /** True when no managed provider is enabled and usable, so the app uses this one. */
  active: boolean;
}

export function toDto(row: AiProviderRow): AiProviderDto {
  const key = resolveApiKey(row);
  return {
    id: row.id,
    name: row.name,
    baseUrl: row.baseUrl,
    model: row.model,
    enabled: row.enabled,
    priority: row.priority,
    timeoutMs: row.timeoutMs,
    structuredOutput: row.structuredOutput === "json_object" ? "json_object" : "json_schema",
    maxConcurrent: row.maxConcurrent,
    maxAttempts: row.maxAttempts,
    keySource: row.apiKeyEncrypted ? "stored" : row.apiKeyEnv ? "env" : "none",
    apiKeyEnv: row.apiKeyEncrypted ? null : row.apiKeyEnv,
    keyStatus: key.ok ? "ok" : key.reason,
    updatedAt: row.updatedAt.toISOString(),
  };
}

// --- validation ------------------------------------------------------------------------------

/** http(s) only, no credentials, no query; a pasted ".../chat/completions" is trimmed to the base. */
export const baseUrlSchema = z
  .string()
  .trim()
  .max(500)
  .transform((v, ctx) => {
    let url: URL;
    try {
      url = new URL(v);
    } catch {
      ctx.addIssue({ code: "custom", message: "آدرس معتبر نیست" });
      return z.NEVER;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") ctx.addIssue({ code: "custom", message: "فقط http یا https" });
    if (url.username || url.password) ctx.addIssue({ code: "custom", message: "کلید یا رمز را در آدرس قرار ندهید" });
    if (url.search || url.hash) ctx.addIssue({ code: "custom", message: "آدرس نباید پارامتر داشته باشد" });
    return `${url.origin}${url.pathname}`.replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
  });

const keyEnvSchema = z
  .string()
  .trim()
  .refine(isAllowedKeyEnv, "نام متغیر باید با _API_KEY تمام شود (به جز SUPADATA_API_KEY و YOUTUBE_API_KEY)");

const fields = {
  name: z.string().trim().min(1).max(60),
  baseUrl: baseUrlSchema,
  model: z.string().trim().min(1).max(200),
  enabled: z.boolean(),
  timeoutMs: z.number().int().min(5_000).max(600_000),
  structuredOutput: z.enum(["json_schema", "json_object"]),
  maxConcurrent: z.number().int().min(1).max(20),
  maxAttempts: z.number().int().min(1).max(6),
  /** New key to store (encrypted). Empty/absent = keep the current one. */
  apiKey: z.string().trim().max(1_000).optional(),
  /** Read the key from this server environment variable instead of storing it. */
  apiKeyEnv: keyEnvSchema.nullish(),
};

export const createProviderSchema = z.object({
  ...fields,
  enabled: fields.enabled.default(true),
  timeoutMs: fields.timeoutMs.default(120_000),
  structuredOutput: fields.structuredOutput.default("json_schema"),
  maxConcurrent: fields.maxConcurrent.default(3),
  maxAttempts: fields.maxAttempts.default(3),
});
export const updateProviderSchema = z.object(fields).partial();

export type CreateProviderInput = z.input<typeof createProviderSchema>;
export type UpdateProviderInput = z.input<typeof updateProviderSchema>;

const invalid = (issue: string) => new AppError("INVALID_INPUT", { issues: [issue] });

function sealKey(apiKey: string): string {
  const secret = keysSecret();
  if (secret.length < 16)
    throw invalid("برای ذخیرهٔ کلید، AUTH_SECRET (یا AI_KEYS_SECRET) را در .env تنظیم کنید؛ یا نام یک متغیر محیطی را وارد کنید.");
  return encryptSecret(apiKey, secret);
}

/** Key columns for an input: a new stored key, an env reference, or nothing (keep). */
function keyColumns(input: { apiKey?: string; apiKeyEnv?: string | null }) {
  if (input.apiKey) return { apiKeyEncrypted: sealKey(input.apiKey), apiKeyEnv: null };
  if (input.apiKeyEnv) return { apiKeyEncrypted: null, apiKeyEnv: input.apiKeyEnv };
  return null;
}

async function withUniqueName<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw invalid("این نام قبلاً استفاده شده است.");
    // Deleted meanwhile (e.g. in another tab).
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") throw new AppError("NOT_FOUND", { status: 404 });
    throw err;
  }
}

// --- operations ------------------------------------------------------------------------------

export async function listProviders(db: PrismaClient): Promise<AiProviderDto[]> {
  const rows = await db.aiProvider.findMany({ orderBy: [{ priority: "asc" }, { createdAt: "asc" }] });
  return rows.map(toDto);
}

export async function envProviderDto(db: PrismaClient): Promise<EnvProviderDto> {
  const e = env();
  const chain = await loadChainConfig(db);
  return { id: ENV_PROVIDER_KEY, name: ENV_PROVIDER_NAME, baseUrl: e.AI_BASE_URL, model: e.AI_MODEL, configured: !!e.AI_API_KEY, active: chain.source === "env" };
}

export async function createProvider(db: PrismaClient, raw: unknown): Promise<AiProviderDto> {
  const input = parse(createProviderSchema, raw);
  const key = keyColumns(input);
  if (!key) throw invalid("کلید API یا نام متغیر محیطی آن را وارد کنید.");
  const last = await db.aiProvider.aggregate({ _max: { priority: true } });
  const row = await withUniqueName(() =>
    db.aiProvider.create({
      data: {
        name: input.name,
        baseUrl: input.baseUrl,
        model: input.model,
        enabled: input.enabled,
        timeoutMs: input.timeoutMs,
        structuredOutput: input.structuredOutput,
        maxConcurrent: input.maxConcurrent,
        maxAttempts: input.maxAttempts,
        priority: (last._max.priority ?? -1) + 1,
        ...key,
      },
    }),
  );
  return toDto(row);
}

export async function updateProvider(db: PrismaClient, id: string, raw: unknown): Promise<AiProviderDto> {
  const input = parse(updateProviderSchema, raw);
  const current = await db.aiProvider.findUnique({ where: { id } });
  if (!current) throw new AppError("NOT_FOUND", { status: 404 });
  const key = keyColumns(input);
  // A stored key is only ever sent to the address it was saved for: pointing a provider at a
  // new address needs the key (or its variable name) entered again.
  if (input.baseUrl !== undefined && input.baseUrl !== current.baseUrl && !key)
    throw invalid("با تغییر آدرس، کلید API (یا نام متغیر آن) را دوباره وارد کنید.");
  const { apiKey: _k, apiKeyEnv: _e, ...rest } = input;
  const row = await withUniqueName(() => db.aiProvider.update({ where: { id }, data: { ...rest, ...(key ?? {}) } }));
  return toDto(row);
}

export async function deleteProvider(db: PrismaClient, id: string): Promise<void> {
  const { count } = await db.aiProvider.deleteMany({ where: { id } });
  if (!count) throw new AppError("NOT_FOUND", { status: 404 });
}

/** Sets the priority order (first = default provider). Ids not listed keep their relative order after. */
export async function reorderProviders(db: PrismaClient, raw: unknown): Promise<AiProviderDto[]> {
  const { ids } = parse(z.object({ ids: z.array(z.string().min(1)).min(1).max(100) }), raw);
  const rows = await db.aiProvider.findMany({ orderBy: [{ priority: "asc" }, { createdAt: "asc" }], select: { id: true } });
  const known = new Set(rows.map((r) => r.id));
  const ordered = [...new Set(ids.filter((id) => known.has(id))), ...rows.map((r) => r.id).filter((id) => !ids.includes(id))];
  await db.$transaction(ordered.map((id, priority) => db.aiProvider.update({ where: { id }, data: { priority } })));
  return listProviders(db);
}

/** Copies the .env provider into the manager, referencing AI_API_KEY rather than copying it. */
export async function importEnvProvider(db: PrismaClient): Promise<AiProviderDto> {
  const e = env();
  return createProvider(db, {
    name: new URL(e.AI_BASE_URL).hostname,
    baseUrl: e.AI_BASE_URL,
    model: e.AI_MODEL,
    apiKeyEnv: "AI_API_KEY",
    timeoutMs: e.AI_TIMEOUT_MS,
    structuredOutput: e.AI_STRUCTURED_OUTPUT,
    maxConcurrent: e.AI_MAX_CONCURRENCY,
  });
}

/** The spec (with key) for testing a provider by id, or "env". Enabled or not. */
export async function specFor(db: PrismaClient, id: string): Promise<ProviderSpec> {
  if (id === ENV_PROVIDER_KEY) {
    const spec = envProviderSpec();
    if (!spec) throw new AppError("AI_NOT_CONFIGURED", { status: 400, detail: "AI_API_KEY is not set" });
    return spec;
  }
  const row = await db.aiProvider.findUnique({ where: { id } });
  if (!row) throw new AppError("NOT_FOUND", { status: 404 });
  const key = resolveApiKey(row);
  if (!key.ok) throw new AppError("AI_NOT_CONFIGURED", { status: 400, detail: `${row.name}: key ${key.reason}` });
  return specFromRow(row, key.apiKey);
}

function parse<S extends z.ZodType>(schema: S, raw: unknown): z.output<S> {
  const r = schema.safeParse(raw);
  if (r.success) return r.data;
  throw new AppError("INVALID_INPUT", { issues: r.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`) });
}
