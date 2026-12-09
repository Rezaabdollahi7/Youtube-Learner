import { NextResponse } from "next/server";
import { apiError, withUser } from "@/lib/api";
import { prisma } from "@/lib/db/prisma";
import { videoIdParam } from "@/lib/validation/video";
import { createNote, listNotes, noteInputSchema } from "@/services/notes/notes";

type Ctx = { params: Promise<{ id: string }> };

export const GET = withUser(async (user, _req: Request, ctx: Ctx) => {
  const id = videoIdParam.safeParse((await ctx.params).id);
  if (!id.success) return apiError("NOT_FOUND", 404);
  return NextResponse.json({ notes: await listNotes(prisma, user.id, id.data) });
});

export const POST = withUser(async (user, req: Request, ctx: Ctx) => {
  const id = videoIdParam.safeParse((await ctx.params).id);
  if (!id.success) return apiError("NOT_FOUND", 404);
  const body = noteInputSchema.safeParse(await req.json().catch(() => null));
  if (!body.success) return apiError("INVALID_INPUT", 400);
  return NextResponse.json({ note: await createNote(prisma, user.id, id.data, body.data) }, { status: 201 });
});
