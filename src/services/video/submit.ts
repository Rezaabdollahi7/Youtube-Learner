import "server-only";
import { Prisma, type PrismaClient } from "@prisma/client";
import { AppError } from "@/lib/errors";
import type { JobQueue } from "@/lib/queue/types";
import type { MetadataProvider, VideoMetadata } from "@/lib/youtube/metadata";
import { parseYouTubeUrl } from "@/lib/youtube/url";

export interface SubmitDeps {
  db: PrismaClient;
  queue: JobQueue;
  /** Quick availability check so private/deleted videos fail immediately in the form. */
  metadata: MetadataProvider;
  dailyLimit: number;
}

export interface SubmitResult {
  videoId: string;
  /** false when the user already had this video, or the analysis is shared from cache. */
  started: boolean;
}

/**
 * Add a YouTube video to a user's library and start its analysis when needed.
 * The analysis is shared per video (docs/PRODUCT.md §7): a completed or running analysis is reused.
 */
export async function submitVideo(userId: string, rawUrl: string, deps: SubmitDeps): Promise<SubmitResult> {
  const parsed = parseYouTubeUrl(rawUrl);
  if (!parsed.ok) throw new AppError("INVALID_URL", { detail: parsed.reason });
  const { videoId: youtubeId } = parsed;
  const { db } = deps;

  const existing = await db.video.findUnique({
    where: { youtubeId },
    select: { id: true, analysis: { select: { status: true } }, users: { where: { userId }, select: { id: true } } },
  });

  // Already in this user's library: just go to it (a FAILED one offers its own retry button).
  if (existing?.users.length) return { videoId: existing.id, started: false };

  await assertQuota(db, userId, deps.dailyLimit);

  if (existing) {
    await db.userVideo.upsert({
      where: { userId_videoId: { userId, videoId: existing.id } },
      create: { userId, videoId: existing.id },
      update: {},
    });
    const status = existing.analysis?.status;
    if (status === "FAILED" || !status) {
      await restart(db, deps.queue, existing.id);
      return { videoId: existing.id, started: true };
    }
    return { videoId: existing.id, started: false }; // COMPLETED (cache hit) or already running
  }

  // New video: check it exists and is public before creating anything.
  let meta: VideoMetadata | null = null;
  try {
    meta = await deps.metadata.get(youtubeId);
  } catch (err) {
    // Permanent problems are reported now; a transient one is left for the worker to retry.
    if (!(err instanceof AppError) || !err.transient) throw err;
  }
  if (meta?.isLive) throw new AppError("VIDEO_LIVE", { status: 422 });

  let videoId: string;
  try {
    const video = await db.video.create({
      data: {
        youtubeId,
        title: meta?.title ?? youtubeId,
        channelTitle: meta?.channelTitle ?? null,
        thumbnailUrl: meta?.thumbnailUrl ?? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
        durationSec: meta?.durationSec ?? null,
        analysis: { create: { status: "PENDING" } },
        users: { create: { userId } },
      },
      select: { id: true },
    });
    videoId = video.id;
  } catch (err) {
    // Another request created the same video concurrently: retry once via the "existing" path.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return submitVideo(userId, rawUrl, deps);
    }
    throw err;
  }

  await enqueueOrFail(db, deps.queue, videoId);
  return { videoId, started: true };
}

async function assertQuota(db: PrismaClient, userId: string, dailyLimit: number) {
  const since = new Date(Date.now() - 24 * 60 * 60_000);
  const count = await db.userVideo.count({ where: { userId, createdAt: { gte: since } } });
  if (count >= dailyLimit) throw new AppError("QUOTA_EXCEEDED", { status: 429 });
}

/** Reset an analysis to PENDING and enqueue it. */
export async function restart(db: PrismaClient, queue: JobQueue, videoId: string) {
  await db.videoAnalysis.upsert({
    where: { videoId },
    create: { videoId, status: "PENDING" },
    update: { status: "PENDING", progress: 0, errorCode: null, errorDetail: null, failedStep: null, completedAt: null },
  });
  await enqueueOrFail(db, queue, videoId);
}

async function enqueueOrFail(db: PrismaClient, queue: JobQueue, videoId: string) {
  try {
    await queue.enqueue("analyze-video", { videoId });
  } catch (err) {
    await db.videoAnalysis.update({
      where: { videoId },
      data: { status: "FAILED", failedStep: "PENDING", errorCode: "PROCESSING_FAILED", errorDetail: `enqueue failed: ${String(err)}` },
    });
    throw new AppError("PROCESSING_FAILED", { status: 503, detail: "enqueue failed", cause: err });
  }
}
