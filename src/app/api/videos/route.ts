import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { apiError, withUser } from "@/lib/api";
import { rateLimit } from "@/lib/auth/rate-limit";
import { prisma } from "@/lib/db/prisma";
import { getQueue } from "@/lib/queue";
import { submitVideoSchema } from "@/lib/validation/video";
import { getMetadataProvider } from "@/lib/youtube";
import { listUserVideos } from "@/services/video/list";
import { submitVideo } from "@/services/video/submit";

export const POST = withUser(async (user, req: Request) => {
  if (!rateLimit(`submit:${user.id}`, 10, 60_000).ok) return apiError("RATE_LIMITED", 429);

  const body = submitVideoSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return apiError("INVALID_URL", 400);

  const result = await submitVideo(user.id, body.data.url, {
    db: prisma,
    queue: getQueue(),
    metadata: getMetadataProvider(),
    dailyLimit: env().DAILY_ANALYSIS_LIMIT,
  });
  return NextResponse.json(result, { status: result.started ? 202 : 200 });
});

export const GET = withUser(async (user) => {
  const items = await listUserVideos(user.id, 60);
  return NextResponse.json({
    items: items.map(({ video, createdAt }) => ({
      id: video.id,
      youtubeId: video.youtubeId,
      title: video.title,
      thumbnailUrl: video.thumbnailUrl,
      status: video.analysis?.status ?? "PENDING",
      addedAt: createdAt,
    })),
  });
});
