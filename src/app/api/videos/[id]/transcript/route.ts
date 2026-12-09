import { NextResponse } from "next/server";
import { env } from "@/config/env";
import { apiError, withUser } from "@/lib/api";
import { rateLimit } from "@/lib/auth/rate-limit";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors";
import { getQueue } from "@/lib/queue";
import { SUBTITLE_MAX_BYTES } from "@/lib/transcript/subtitles";
import { videoIdParam } from "@/lib/validation/video";
import { uploadSubtitles } from "@/services/transcript/upload";

/** Multipart overhead allowed on top of the file itself. */
const ENVELOPE_BYTES = 16_384;

/** POST multipart/form-data with one `file` field (.srt or .vtt). */
export const POST = withUser(async (user, req: Request, ctx: { params: Promise<{ id: string }> }) => {
  const id = videoIdParam.safeParse((await ctx.params).id);
  if (!id.success) return apiError("NOT_FOUND", 404);
  if (!rateLimit(`subtitle:${user.id}`, 10, 60_000).ok) return apiError("RATE_LIMITED", 429);

  // Refuse oversized bodies before reading them.
  const declared = Number(req.headers.get("content-length") ?? NaN);
  if (Number.isFinite(declared) && declared > SUBTITLE_MAX_BYTES + ENVELOPE_BYTES) {
    throw new AppError("SUBTITLE_FILE_TOO_LARGE", { status: 413 });
  }
  if (!req.headers.get("content-type")?.startsWith("multipart/form-data")) return apiError("INVALID_INPUT", 400);

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return apiError("INVALID_INPUT", 400);
  }
  const file = form.get("file");
  if (!(file instanceof File)) return apiError("INVALID_INPUT", 400);
  if (file.size > SUBTITLE_MAX_BYTES) throw new AppError("SUBTITLE_FILE_TOO_LARGE", { status: 413 });

  const result = await uploadSubtitles(
    user.id,
    id.data,
    { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) },
    { db: prisma, queue: getQueue(), maxDurationSec: env().MAX_VIDEO_DURATION_MIN * 60 },
  );
  return NextResponse.json({ ok: true, ...result }, { status: 202 });
});
