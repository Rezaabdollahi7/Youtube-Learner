import "server-only";
import { prisma } from "@/lib/db/prisma";

/** A user's video history, newest first. Always scoped by the session user's id. */
export function listUserVideos(userId: string, take = 12) {
  return prisma.userVideo.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      createdAt: true,
      video: {
        select: {
          id: true,
          youtubeId: true,
          title: true,
          channelTitle: true,
          thumbnailUrl: true,
          durationSec: true,
          analysis: { select: { status: true, overview: true, errorCode: true } },
        },
      },
    },
  });
}

export type UserVideoListItem = Awaited<ReturnType<typeof listUserVideos>>[number];
