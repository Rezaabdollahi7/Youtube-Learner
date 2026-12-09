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
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_SECRET: optionalString,

  AI_PROVIDER: z.enum(["gemini", "openai-compatible"]).default("gemini"),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(600_000).default(60_000),

  GEMINI_API_KEY: optionalString,
  GEMINI_MODEL: z.preprocess(emptyToUndefined, z.string().default("gemini-flash-latest")),
  GEMINI_BASE_URL: z.preprocess(
    emptyToUndefined,
    z.url().default("https://generativelanguage.googleapis.com/v1beta"),
  ),

  OPENAI_BASE_URL: z.preprocess(emptyToUndefined, z.url().default("https://api.openai.com/v1")),
  OPENAI_API_KEY: optionalString,
  OPENAI_MODEL: optionalString,

  YOUTUBE_API_KEY: optionalString,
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
