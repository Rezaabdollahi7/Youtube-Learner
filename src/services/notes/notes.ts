import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { AppError } from "@/lib/errors";
import { getUserVideo } from "@/services/video/access";

export const noteInputSchema = z.object({
  content: z.string().trim().min(1).max(5_000),
  /** Anchor in the video, or null for a note without a time. */
  timestampMs: z.number().int().min(0).max(12 * 3_600_000).nullable().optional(),
});
export type NoteInput = z.infer<typeof noteInputSchema>;

const select = { id: true, content: true, timestampMs: true, createdAt: true, updatedAt: true } as const;
export type NoteDto = { id: string; content: string; timestampMs: number | null; createdAt: string; updatedAt: string };

const toDto = (n: { id: string; content: string; timestampMs: number | null; createdAt: Date; updatedAt: Date }): NoteDto => ({
  ...n,
  createdAt: n.createdAt.toISOString(),
  updatedAt: n.updatedAt.toISOString(),
});

/** Notes in video order: anchored notes by time, then unanchored ones by creation. */
export async function listNotes(db: PrismaClient, userId: string, videoId: string): Promise<NoteDto[]> {
  await getUserVideo(db, userId, videoId);
  const rows = await db.videoNote.findMany({ where: { userId, videoId }, select, orderBy: [{ timestampMs: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }] });
  return rows.map(toDto);
}

export async function createNote(db: PrismaClient, userId: string, videoId: string, input: NoteInput): Promise<NoteDto> {
  await getUserVideo(db, userId, videoId);
  const note = await db.videoNote.create({
    data: { userId, videoId, content: input.content, timestampMs: input.timestampMs ?? null },
    select,
  });
  return toDto(note);
}

export async function updateNote(db: PrismaClient, userId: string, videoId: string, noteId: string, input: NoteInput): Promise<NoteDto> {
  const { count } = await db.videoNote.updateMany({
    where: { id: noteId, userId, videoId },
    data: { content: input.content, ...(input.timestampMs !== undefined && { timestampMs: input.timestampMs }) },
  });
  if (count === 0) throw new AppError("NOT_FOUND", { status: 404 });
  return toDto(await db.videoNote.findUniqueOrThrow({ where: { id: noteId }, select }));
}

export async function deleteNote(db: PrismaClient, userId: string, videoId: string, noteId: string) {
  const { count } = await db.videoNote.deleteMany({ where: { id: noteId, userId, videoId } });
  if (count === 0) throw new AppError("NOT_FOUND", { status: 404 });
}
