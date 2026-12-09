import { NextResponse } from "next/server";
import { apiError, withUser } from "@/lib/api";
import { rateLimit } from "@/lib/auth/rate-limit";
import { prisma } from "@/lib/db/prisma";
import { getQueue } from "@/lib/queue";
import { videoIdParam } from "@/lib/validation/video";
import { retryAnalysis } from "@/services/video/access";

export const POST = withUser(async (user, _req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = videoIdParam.safeParse((await ctx.params).id);
  if (!id.success) return apiError("NOT_FOUND", 404);
  if (!rateLimit(`retry:${user.id}`, 10, 60_000).ok) return apiError("RATE_LIMITED", 429);
  await retryAnalysis(prisma, getQueue(), user.id, id.data);
  return NextResponse.json({ ok: true }, { status: 202 });
});
