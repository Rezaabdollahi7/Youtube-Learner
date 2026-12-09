import { NextResponse } from "next/server";
import { apiError, withUser } from "@/lib/api";
import { prisma } from "@/lib/db/prisma";
import { videoIdParam } from "@/lib/validation/video";
import { deleteNote, noteInputSchema, updateNote } from "@/services/notes/notes";

type Ctx = { params: Promise<{ id: string; noteId: string }> };

async function ids(ctx: Ctx) {
  const p = await ctx.params;
  const id = videoIdParam.safeParse(p.id);
  const noteId = videoIdParam.safeParse(p.noteId);
  return id.success && noteId.success ? { videoId: id.data, noteId: noteId.data } : null;
}

export const PATCH = withUser(async (user, req: Request, ctx: Ctx) => {
  const p = await ids(ctx);
  if (!p) return apiError("NOT_FOUND", 404);
  const body = noteInputSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return apiError("INVALID_INPUT", 400);
  return NextResponse.json({ note: await updateNote(prisma, user.id, p.videoId, p.noteId, body.data) });
});

export const DELETE = withUser(async (user, _req: Request, ctx: Ctx) => {
  const p = await ids(ctx);
  if (!p) return apiError("NOT_FOUND", 404);
  await deleteNote(prisma, user.id, p.videoId, p.noteId);
  return new NextResponse(null, { status: 204 });
});
