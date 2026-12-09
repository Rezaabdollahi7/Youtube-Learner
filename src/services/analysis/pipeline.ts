import type { AnalysisStatus, Prisma, PrismaClient } from "@prisma/client";
import { AiError } from "@/lib/ai/errors";
import type { AiProvider } from "@/lib/ai/types";
import { AppError } from "@/lib/errors";
import { TransientJobError } from "@/lib/queue/types";
import { normalizeTranscript } from "@/lib/transcript/normalize";
import type { TranscriptProvider, TranscriptSegment } from "@/lib/transcript/types";
import type { MetadataProvider } from "@/lib/youtube/metadata";
import { assertUsableTranscript, isUploadedSource, loadTranscript, storeTranscript } from "@/services/transcript/store";
import { analyzeTranscript } from "./engine";

export interface PipelineDeps {
  db: PrismaClient;
  metadata: MetadataProvider;
  transcript: TranscriptProvider;
  /** Resolved lazily so a missing AI key fails at the ANALYZING step, after the transcript is stored. */
  ai: () => AiProvider;
  maxDurationSec: number;
  log?: (msg: string, extra?: Record<string, unknown>) => void;
}

/** Progress shown at the start of each step (0–100). ANALYZING advances to 95 as AI calls finish. */
const PROGRESS: Record<AnalysisStatus, number> = {
  PENDING: 0,
  FETCHING_METADATA: 10,
  EXTRACTING_TRANSCRIPT: 25,
  ANALYZING: 35,
  COMPLETED: 100,
  FAILED: 0,
};

/** AI failures in the application's own error vocabulary. */
export function fromAiError(err: AiError): AppError {
  const detail = `ai ${err.code}: ${err.message}`.slice(0, 500);
  switch (err.code) {
    case "NOT_CONFIGURED":
    case "AUTH":
      return new AppError("AI_NOT_CONFIGURED", { detail, cause: err });
    case "RATE_LIMITED":
    case "TIMEOUT":
    case "UPSTREAM":
      return new AppError("AI_SERVICE_BUSY", { transient: true, detail, cause: err });
    case "INVALID_OUTPUT":
    case "TRUNCATED":
      return new AppError("PROCESSING_FAILED", { transient: true, detail, cause: err });
    default:
      return new AppError("PROCESSING_FAILED", { detail, cause: err });
  }
}

/**
 * Runs one analysis attempt for a video. Steps are idempotent, so a retried job simply
 * starts over (reusing a transcript that is already stored). Failures are classified:
 *  - permanent AppError (private, deleted, too long, …) → analysis FAILED, job done;
 *  - transient (network, 5xx, rate limits) → TransientJobError so the queue retries; on the
 *    last attempt the analysis is marked FAILED with that code instead.
 */
export async function runAnalysis(videoId: string, ctx: { attempt: number; maxAttempts: number }, deps: PipelineDeps) {
  const { db, log = () => {} } = deps;
  const analysis = await db.videoAnalysis.findUnique({ where: { videoId }, include: { video: true } });
  if (!analysis) return log("analysis missing, skipping", { videoId });
  if (analysis.status === "COMPLETED") return log("already completed", { videoId });
  const video = analysis.video;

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
    const meta = await deps.metadata.get(video.youtubeId);
    let durationSec = meta.durationSec ?? video.durationSec;
    await db.video.update({
      where: { id: videoId },
      data: { title: meta.title, channelTitle: meta.channelTitle, thumbnailUrl: meta.thumbnailUrl, durationSec },
    });
    if (meta.isLive) throw new AppError("VIDEO_LIVE");
    const tooLong = (sec: number | null) => {
      if (sec !== null && sec > deps.maxDurationSec) throw new AppError("VIDEO_TOO_LONG", { detail: `${sec}s > ${deps.maxDurationSec}s` });
    };
    tooLong(durationSec);

    // 2. Transcript — independent of the AI step: any source ends as stored segments. ----
    await enter("EXTRACTING_TRANSCRIPT");
    let segments: TranscriptSegment[] = [];
    const reusable = isUploadedSource(video.transcriptSource) || video.transcriptSource === deps.transcript.id;
    if (reusable) segments = await loadTranscript(db, videoId);
    if (segments.length === 0) {
      const raw = await deps.transcript.fetch(video.youtubeId, { language: "en" });
      const normalized = normalizeTranscript(raw);
      assertUsableTranscript(normalized);
      segments = normalized.segments;
      // oEmbed gives no duration; the transcript's end is the best estimate we have.
      const estimated = durationSec ?? Math.ceil(normalized.durationMs / 1000);
      await storeTranscript(db, videoId, normalized, durationSec === null ? { durationSec: estimated } : {});
      durationSec = estimated;
      tooLong(durationSec);
    } else {
      log("reusing stored transcript", { videoId, source: video.transcriptSource, segments: segments.length });
    }
    const durationMs = Math.max((durationSec ?? 0) * 1000, segments.at(-1)!.endMs);

    // 3. AI analysis ------------------------------------------------------------
    await enter("ANALYZING");
    const ai = deps.ai();
    const result = await analyzeTranscript(
      ai,
      { title: meta.title, channel: meta.channelTitle, segments, durationMs },
      {
        onProgress: async (f) => {
          await db.videoAnalysis.update({ where: { videoId }, data: { progress: Math.round(PROGRESS.ANALYZING + f * 60) } });
        },
      },
    );

    await db.$transaction(async (tx) => {
      await tx.videoChapter.deleteMany({ where: { videoId } });
      await tx.vocabularyItem.deleteMany({ where: { videoId } });
      await tx.videoChapter.createMany({
        data: result.chapters.map((c, index) => ({ videoId, index, ...c, keyPoints: c.keyPoints as Prisma.InputJsonValue })),
      });
      await tx.vocabularyItem.createMany({ data: result.vocabulary.map((v) => ({ videoId, ...v })), skipDuplicates: true });
      await tx.videoAnalysis.update({
        where: { videoId },
        data: {
          status: "COMPLETED",
          progress: 100,
          overview: result.overview as Prisma.InputJsonValue,
          summary: result.summary as Prisma.InputJsonValue,
          keyTakeaways: result.takeaways as Prisma.InputJsonValue,
          model: result.model,
          promptVersion: result.promptVersion,
          completedAt: new Date(),
        },
      });
    });
    log("analysis completed", { videoId, chapters: result.chapters.length, vocabulary: result.vocabulary.length });
  } catch (caught) {
    const err = caught instanceof AiError ? fromAiError(caught) : caught;
    const appErr = err instanceof AppError ? err : null;
    const transient = appErr ? appErr.transient : true; // unknown errors (DB blips, bugs) get the retry budget
    if (transient && ctx.attempt < ctx.maxAttempts) {
      log("transient failure, will retry", { videoId, step, attempt: ctx.attempt, error: String(caught) });
      throw new TransientJobError(String((err as Error)?.message ?? err), { cause: caught });
    }
    const code = appErr?.code ?? "PROCESSING_FAILED";
    log("analysis failed", { videoId, step, code, error: String(caught) });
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
