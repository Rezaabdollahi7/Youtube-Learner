import "server-only";
import { z } from "zod";

/**
 * Server-only environment. Importing this module from a client component fails the build
 * (via `server-only`), so secrets such as GEMINI_API_KEY can never reach the browser.
 * Values are read lazily so `next build` works without runtime secrets.
 */
const emptyToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalString = z.preprocess(emptyToUndefined, z.string().optional());

const serverEnvSchema = z.object({
  NODE_ENV: z.preprocess(emptyToUndefined, z.enum(["development", "test", "production"]).default("development")),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_SECRET: optionalString,
  /**
   * Personal tool: only the first account can be created (the owner). Set "true" to allow
   * more sign-ups, e.g. temporarily or for test runs.
   */
  ALLOW_REGISTRATION: z.preprocess(emptyToUndefined, z.stringbool().default(false)),

  AI_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["openai-compatible", "gemini"]).default("openai-compatible")),
  AI_TIMEOUT_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1_000).max(600_000).default(120_000)),
  /** AI requests in flight at once per process. FreeModel allows 3 per account. */
  AI_MAX_CONCURRENCY: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(20).default(3)),

  // OpenAI-compatible endpoint (default: FreeModel → DeepSeek).
  AI_BASE_URL: z.preprocess(emptyToUndefined, z.url().default("https://freemodel.in/v1")),
  AI_API_KEY: optionalString,
  AI_MODEL: z.preprocess(emptyToUndefined, z.string().default("deepseek-v4.1-flash-1017")),
  /** json_schema: send the schema natively; json_object: JSON mode + schema in the prompt. */
  AI_STRUCTURED_OUTPUT: z.preprocess(emptyToUndefined, z.enum(["json_schema", "json_object"]).default("json_schema")),

  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.preprocess(emptyToUndefined, z.string().default("gemini-flash-latest")),
  GEMINI_BASE_URL: z.preprocess(
    emptyToUndefined,
    z.url().default("https://generativelanguage.googleapis.com/v1beta"),
  ),

  YOUTUBE_API_KEY: optionalString,

  /**
   * Transcript source. Unset: "supadata" when SUPADATA_API_KEY is set, otherwise "none"
   * (users can still upload subtitle files). "supadata-mock" serves documented-format
   * fixtures for development without a key — never use it in production.
   */
  TRANSCRIPT_PROVIDER: z.preprocess(emptyToUndefined, z.enum(["supadata", "supadata-mock", "none"]).optional()),
  SUPADATA_API_KEY: optionalString,
  SUPADATA_BASE_URL: z.preprocess(emptyToUndefined, z.url().default("https://api.supadata.ai/v1")),
  /** native: existing captions only. auto: fall back to Supadata's AI transcription (costs more credits). */
  SUPADATA_MODE: z.preprocess(emptyToUndefined, z.enum(["native", "auto"]).default("native")),
  SUPADATA_TIMEOUT_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1_000).max(120_000).default(30_000)),
  /** Upper bound for an asynchronous Supadata job (HTTP 202 → polling). */
  SUPADATA_JOB_TIMEOUT_MS: z.preprocess(emptyToUndefined, z.coerce.number().int().min(5_000).max(900_000).default(180_000)),
  SUPADATA_MOCK_SCENARIO: z.preprocess(
    emptyToUndefined,
    z.enum(["transcript", "async", "unavailable", "rate-limit", "quota", "non-english", "server-error", "invalid"]).default("transcript"),
  ),

  /** postgres: jobs run in `npm run worker`; inline: jobs run inside the web process (dev only). */
  QUEUE_DRIVER: z.preprocess(emptyToUndefined, z.enum(["postgres", "inline"]).default("postgres")),
  MAX_VIDEO_DURATION_MIN: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(600).default(120)),
  DAILY_ANALYSIS_LIMIT: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1).max(1000).default(20)),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cached: ServerEnv | undefined;

export function env(): ServerEnv {
  if (cached) return cached;
  const parsed = serverEnvSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid server environment:\n${issues}`);
  }
  cached = parsed.data;
  return cached;
}

/** Test helper: forget the cached env so a test can change process.env. */
export function resetEnvCache() {
  cached = undefined;
}
