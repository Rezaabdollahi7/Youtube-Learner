import "server-only";
import type { PrismaClient } from "@prisma/client";
import { AppError, RETRYABLE_ANALYSIS_ERRORS, SUBTITLE_UPLOAD_ERRORS } from "@/lib/errors";
import type { JobQueue } from "@/lib/queue/types";
import { restart } from "./submit";

/**
 * A video is visible to a user only through their UserVideo row. Knowing a video id is
 * not enough: every read goes through this check and 404s otherwise.
 */
export async function getUserVideo(db: PrismaClient, userId: string, videoId: string) {
  const row = await db.userVideo.findUnique({
    where: { userId_videoId: { userId, videoId } },
    select: {
      createdAt: true,
      video: {
        select: {
          id: true,
          youtubeId: true,
          title: true,
          channelTitle: true,
          thumbnailUrl: true,
          durationSec: true,
          transcriptSource: true,
          analysis: {
            select: { status: true, progress: true, errorCode: true, failedStep: true, updatedAt: true, overview: true },
          },
        },
      },
    },
  });
  if (!row) throw new AppError("NOT_FOUND", { status: 404 });
  return row.video;
}

export type UserVideoDetail = Awaited<ReturnType<typeof getUserVideo>>;

export async function getAnalysisStatus(db: PrismaClient, userId: string, videoId: string) {
  const video = await getUserVideo(db, userId, videoId);
  const a = video.analysis;
  return {
    status: a?.status ?? "PENDING",
    progress: a?.progress ?? 0,
    errorCode: a?.errorCode ?? null,
    failedStep: a?.failedStep ?? null,
    retryable: a?.status === "FAILED" && RETRYABLE_ANALYSIS_ERRORS.has(a.errorCode ?? ""),
    canUploadSubtitles: canUploadSubtitles(a),
  } as const;
}

/** The subtitle-upload alternative is offered only after a failure that a user-supplied transcript fixes. */
export const canUploadSubtitles = (a: { status: string; errorCode: string | null } | null | undefined) =>
  a?.status === "FAILED" && SUBTITLE_UPLOAD_ERRORS.has(a.errorCode ?? "");

export async function retryAnalysis(db: PrismaClient, queue: JobQueue, userId: string, videoId: string) {
  const video = await getUserVideo(db, userId, videoId);
  const a = video.analysis;
  if (a?.status !== "FAILED" || !RETRYABLE_ANALYSIS_ERRORS.has(a.errorCode ?? "")) {
    throw new AppError("NOT_RETRYABLE", { status: 409 });
  }
  // Claim the FAILED → PENDING transition atomically, so a double click enqueues one job, not two.
  const { count } = await db.videoAnalysis.updateMany({ where: { videoId, status: "FAILED" }, data: { status: "PENDING" } });
  if (count === 0) throw new AppError("NOT_RETRYABLE", { status: 409 });
  await restart(db, queue, videoId);
}

export async function touchUserVideo(db: PrismaClient, userId: string, videoId: string) {
  await db.userVideo.updateMany({ where: { userId, videoId }, data: { lastOpenedAt: new Date() } });
}
