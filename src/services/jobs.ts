import "server-only";
import { env } from "@/config/env";
import { prisma } from "@/lib/db/prisma";
import { getAiProvider } from "@/lib/ai";
import { getTranscriptProvider } from "@/lib/transcript";
import type { JobPayloads, JobType } from "@/lib/queue/types";
import { getMetadataProvider } from "@/lib/youtube";
import { runAnalysis } from "./analysis/pipeline";

const log = (msg: string, extra?: Record<string, unknown>) =>
  console.log(`[jobs] ${msg}${extra ? ` ${JSON.stringify(extra)}` : ""}`);

/** Dispatches a job to its handler. Shared by the worker and the inline queue. */
export async function runJob<T extends JobType>(
  type: T,
  payload: JobPayloads[T],
  ctx: { attempt: number; maxAttempts: number },
): Promise<void> {
  switch (type) {
    case "analyze-video":
      return runAnalysis(payload.videoId, ctx, {
        db: prisma,
        metadata: getMetadataProvider(),
        transcript: getTranscriptProvider(),
        ai: getAiProvider,
        maxDurationSec: env().MAX_VIDEO_DURATION_MIN * 60,
        log,
      });
    default:
      throw new Error(`Unknown job type ${String(type)}`);
  }
}
