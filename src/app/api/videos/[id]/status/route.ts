import { NextResponse } from "next/server";
import { apiError, withUser } from "@/lib/api";
import { prisma } from "@/lib/db/prisma";
import { messageFa } from "@/lib/errors";
import { videoIdParam } from "@/lib/validation/video";
import { getAnalysisStatus } from "@/services/video/access";

export const GET = withUser(async (user, _req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = videoIdParam.safeParse((await ctx.params).id);
  if (!id.success) return apiError("NOT_FOUND", 404);
  const s = await getAnalysisStatus(prisma, user.id, id.data);
  return NextResponse.json(
    { ...s, errorMessage: s.errorCode ? messageFa(s.errorCode) : null },
    { headers: { "cache-control": "no-store" } },
  );
});
