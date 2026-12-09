import "server-only";
import { env } from "@/config/env";
import { AiError } from "./errors";
import { GeminiProvider } from "./providers/gemini";
import { OpenAICompatibleProvider } from "./providers/openai-compatible";
import type { AiProvider } from "./types";

export { AiError } from "./errors";
export type { AiErrorCode } from "./errors";
export type { AiProvider, ChatTurn } from "./types";

let cached: AiProvider | undefined;

/**
 * The single entry point business logic uses. Which adapter is returned is purely
 * configuration (AI_PROVIDER); services never import a concrete provider.
 * Throws AiError("NOT_CONFIGURED") when the selected provider has no key.
 */
export function getAiProvider(): AiProvider {
  if (cached) return cached;
  const e = env();
  switch (e.AI_PROVIDER) {
    case "gemini":
      cached = new GeminiProvider({
        apiKey: e.GEMINI_API_KEY ?? "",
        model: e.GEMINI_MODEL,
        baseUrl: e.GEMINI_BASE_URL,
        timeoutMs: e.AI_TIMEOUT_MS,
        maxConcurrent: e.AI_MAX_CONCURRENCY,
      });
      break;
    case "openai-compatible":
      cached = new OpenAICompatibleProvider({
        apiKey: e.AI_API_KEY ?? "",
        model: e.AI_MODEL,
        baseUrl: e.AI_BASE_URL,
        structuredOutput: e.AI_STRUCTURED_OUTPUT,
        timeoutMs: e.AI_TIMEOUT_MS,
        maxConcurrent: e.AI_MAX_CONCURRENCY,
      });
      break;
    default: {
      const never: never = e.AI_PROVIDER;
      throw new AiError("NOT_CONFIGURED", `Unknown AI_PROVIDER ${String(never)}`);
    }
  }
  return cached;
}

/** True when the configured provider has the credentials it needs. */
export function isAiConfigured(): boolean {
  try {
    getAiProvider();
    return true;
  } catch (err) {
    if (err instanceof AiError && err.code === "NOT_CONFIGURED") return false;
    throw err;
  }
}
