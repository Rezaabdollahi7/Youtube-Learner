import type { PrismaClient } from "@prisma/client";
import { AppError, SUBTITLE_UPLOAD_ERRORS } from "@/lib/errors";
import type { JobQueue } from "@/lib/queue/types";
import { normalizeTranscript } from "@/lib/transcript/normalize";
import { checkSubtitleFile, decodeSubtitleBytes, parseSubtitles } from "@/lib/transcript/subtitles";
import { formatTimestamp } from "@/lib/utils/digits";
import { assertUsableTranscript, storeTranscript } from "./store";

export interface UploadDeps {
  db: PrismaClient;
  queue: JobQueue;
  maxDurationSec: number;
}

/** Subtitles may run a little past the reported duration (end cards, rounding). */
const DURATION_TOLERANCE_MS = 60_000;

/**
 * A user supplies the transcript for a video whose automatic transcript failed.
 * Validates the file completely before anything is stored, then restarts the analysis,
 * which reuses the uploaded segments. Only allowed for the user's own video, and only
 * after a failure the user can fix this way (no replacing a working transcript).
 */
export async function uploadSubtitles(
  userId: string,
  videoId: string,
  file: { name: string; bytes: Uint8Array },
  deps: UploadDeps,
): Promise<{ segments: number; durationMs: number; format: "srt" | "vtt" }> {
  const { db } = deps;
  const owned = await db.userVideo.findUnique({
    where: { userId_videoId: { userId, videoId } },
    select: { video: { select: { durationSec: true, analysis: { select: { status: true, errorCode: true } } } } },
  });
  if (!owned) throw new AppError("NOT_FOUND", { status: 404 });
  const a = owned.video.analysis;
  if (a?.status !== "FAILED" || !SUBTITLE_UPLOAD_ERRORS.has(a.errorCode ?? "")) {
    throw new AppError("UPLOAD_NOT_ALLOWED", { status: 409, detail: `status=${a?.status} code=${a?.errorCode}` });
  }

  checkSubtitleFile(file.name, file.bytes.byteLength);
  const parsed = parseSubtitles(file.name, decodeSubtitleBytes(file.bytes));
  const normalized = normalizeTranscript({ language: "en", source: `upload:${parsed.format}`, cues: parsed.cues });
  assertUsableTranscript(normalized);

  const durationSec = owned.video.durationSec;
  if (durationSec !== null && normalized.durationMs > durationSec * 1000 + DURATION_TOLERANCE_MS) {
    throw new AppError("INVALID_SUBTITLE_FILE", {
      status: 422,
      issues: [
        `زمان‌بندی زیرنویس (${formatTimestamp(normalized.durationMs)}) از طول ویدیو (${formatTimestamp(durationSec * 1000)}) بیشتر است. احتمالاً فایل مربوط به ویدیوی دیگری است.`,
      ],
      detail: `subtitle end ${normalized.durationMs}ms > video ${durationSec}s`,
    });
  }
  if (normalized.durationMs > deps.maxDurationSec * 1000) {
    throw new AppError("VIDEO_TOO_LONG", { status: 422, detail: `subtitle end ${normalized.durationMs}ms` });
  }

  // Claim the failed analysis atomically so two concurrent uploads cannot both restart it.
  const claimed = await db.videoAnalysis.updateMany({
    where: { videoId, status: "FAILED" },
    data: { status: "PENDING", progress: 0, errorCode: null, errorDetail: null, failedStep: null, completedAt: null },
  });
  if (claimed.count === 0) throw new AppError("UPLOAD_NOT_ALLOWED", { status: 409, detail: "analysis changed meanwhile" });

  try {
    await storeTranscript(db, videoId, normalized, {
      transcriptUploadedById: userId,
      ...(durationSec === null && { durationSec: Math.ceil(normalized.durationMs / 1000) }),
    });
    await deps.queue.enqueue("analyze-video", { videoId });
  } catch (err) {
    await db.videoAnalysis.update({
      where: { videoId },
      data: { status: "FAILED", failedStep: "EXTRACTING_TRANSCRIPT", errorCode: "PROCESSING_FAILED", errorDetail: `upload store/enqueue failed: ${String(err)}`.slice(0, 1000) },
    });
    throw new AppError("PROCESSING_FAILED", { status: 503, detail: "upload store/enqueue failed", cause: err });
  }
  return { segments: normalized.segments.length, durationMs: normalized.durationMs, format: parsed.format };
}
