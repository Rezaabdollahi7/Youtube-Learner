import type { AnalysisStatus, PrismaClient } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { TransientJobError } from "@/lib/queue/types";
import type { TranscriptProvider } from "@/lib/transcript/types";
import type { MetadataProvider } from "@/lib/youtube/metadata";

export interface PipelineDeps {
  db: PrismaClient;
  metadata: MetadataProvider;
  transcript: TranscriptProvider;
  maxDurationSec: number;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
}

/** Progress shown at the start of each step (0–100). */
const PROGRESS: Record<AnalysisStatus, number> = {
  PENDING: 0,
  FETCHING_METADATA: 10,
  EXTRACTING_TRANSCRIPT: 25,
  ANALYZING: 35,
  COMPLETED: 100,
  FAILED: 0,
};

/**
 * Runs one analysis attempt for a video. Steps are idempotent, so a retried job simply
 * starts over. Failures are classified:
 *  - permanent AppError (private, deleted, too long, …) → analysis FAILED, job done;
 *  - transient (network, 5xx) → TransientJobError so the queue retries; on the last attempt
 *    the analysis is marked FAILED with that code instead.
 */
export async function runAnalysis(videoId: string, ctx: { attempt: number; maxAttempts: number }, deps: PipelineDeps) {
  const { db, log = () => {} } = deps;
  const analysis = await db.videoAnalysis.findUnique({ where: { videoId }, include: { video: true } });
  if (!analysis) return log("analysis missing, skipping", { videoId });
  if (analysis.status === "COMPLETED") return log("already completed", { videoId });

  let step: AnalysisStatus = "FETCHING_METADATA";
  const enter = async (s: AnalysisStatus) => {
    step = s;
    await db.videoAnalysis.update({
      where: { videoId },
      data: {
        status: s,
        progress: PROGRESS[s],
        ...(s === "FETCHING_METADATA" && { startedAt: new Date(), attempts: { increment: 1 }, errorCode: null, errorDetail: null, failedStep: null }),
      },
    });
  };

  try {
    // 1. Metadata ---------------------------------------------------------------
    await enter("FETCHING_METADATA");
    const meta = await deps.metadata.get(analysis.video.youtubeId);
    await db.video.update({
      where: { id: videoId },
      data: {
        title: meta.title,
        channelTitle: meta.channelTitle,
        thumbnailUrl: meta.thumbnailUrl,
        ...(meta.durationSec !== null && { durationSec: meta.durationSec }),
      },
    });
    if (meta.isLive) throw new AppError("VIDEO_LIVE");
    if (meta.durationSec !== null && meta.durationSec > deps.maxDurationSec) {
      throw new AppError("VIDEO_TOO_LONG", { detail: `${meta.durationSec}s > ${deps.maxDurationSec}s` });
    }

    // 2. Transcript -------------------------------------------------------------
    await enter("EXTRACTING_TRANSCRIPT");
    await deps.transcript.fetch(analysis.video.youtubeId, { preferLanguages: ["en", "en-US", "en-GB"] });

    // 3. Analysis — Phase 3 (transcript storage, AI summary, timeline, vocabulary).
    throw new AppError("PROCESSING_FAILED", { detail: "analysis engine not implemented yet (Phase 3)" });
  } catch (err) {
    const appErr = err instanceof AppError ? err : null;
    const transient = appErr ? appErr.transient : true; // unknown errors (DB blips, bugs) get the retry budget
    if (transient && ctx.attempt < ctx.maxAttempts) {
      log("transient failure, will retry", { videoId, step, attempt: ctx.attempt, error: String(err) });
      throw new TransientJobError(String((err as Error)?.message ?? err), { cause: err });
    }
    const code = appErr?.code ?? "PROCESSING_FAILED";
    log("analysis failed", { videoId, step, code, error: String(err) });
    await db.videoAnalysis.update({
      where: { videoId },
      data: {
        status: "FAILED",
        failedStep: step,
        errorCode: code,
        errorDetail: (appErr?.detail ?? String((err as Error)?.message ?? err)).slice(0, 1_000),
        completedAt: new Date(),
      },
    });
  }
}
