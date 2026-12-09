import "server-only";
import { prisma } from "@/lib/db/prisma";
import { AiError } from "./errors";
import { appCallObserver } from "./call-log";
import { buildChain, loadChainConfig } from "./registry";
import type { AiProvider } from "./types";

export { AiError } from "./errors";
export type { AiErrorCode } from "./errors";
export type { AiProvider, ChatTurn } from "./types";

/**
 * The single entry point business logic uses: the configured providers as one AiProvider,
 * with automatic fallback in priority order (see registry.ts and fallback.ts). Call it once per
 * unit of work (an analysis, a chat answer) so configuration changes apply without a restart.
 * Throws AiError("NOT_CONFIGURED") when no provider is usable.
 */
export async function getAiProvider(): Promise<AiProvider> {
  return buildChain(await loadChainConfig(prisma), appCallObserver(prisma));
}

/** True when at least one provider is usable. */
export async function isAiConfigured(): Promise<boolean> {
  try {
    await getAiProvider();
    return true;
  } catch (err) {
    if (err instanceof AiError && err.code === "NOT_CONFIGURED") return false;
    throw err;
  }
}
