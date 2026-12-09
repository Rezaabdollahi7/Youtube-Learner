import type { Prisma, PrismaClient } from "@prisma/client";
import { AppError } from "@/lib/errors";
import { looksEnglish } from "@/lib/transcript/normalize";
import type { NormalizedTranscript, TranscriptSegment } from "@/lib/transcript/types";

/** Below this many words there is nothing meaningful to analyse. */
export const MIN_TRANSCRIPT_WORDS = 40;

/** Checks every transcript must pass, whatever its source. */
export function assertUsableTranscript(t: NormalizedTranscript) {
  const words = t.segments.reduce((n, s) => n + s.text.split(" ").length, 0);
  if (t.segments.length === 0 || words < MIN_TRANSCRIPT_WORDS) {
    throw new AppError("TRANSCRIPT_TOO_SHORT", { status: 422, detail: `${words} words in ${t.segments.length} segments` });
  }
  if (!looksEnglish(t.segments)) {
    throw new AppError("NON_ENGLISH_TRANSCRIPT", { status: 422, detail: `language=${t.language ?? "unknown"}` });
  }
}

/** Replace a video's stored transcript atomically. */
export async function storeTranscript(
  db: PrismaClient | Prisma.TransactionClient,
  videoId: string,
  t: NormalizedTranscript,
  extra: Prisma.VideoUpdateInput = {},
) {
  const write = async (tx: Prisma.TransactionClient) => {
    await tx.transcriptSegment.deleteMany({ where: { videoId } });
    await tx.transcriptSegment.createMany({
      data: t.segments.map((s) => ({ videoId, index: s.index, startMs: s.startMs, endMs: s.endMs, text: s.text })),
    });
    await tx.video.update({
      where: { id: videoId },
      data: { transcriptSource: t.source, language: t.language ?? "en", ...extra },
    });
  };
  return "$transaction" in db ? db.$transaction(write) : write(db);
}

export async function loadTranscript(db: PrismaClient, videoId: string): Promise<TranscriptSegment[]> {
  return db.transcriptSegment.findMany({
    where: { videoId },
    orderBy: { index: "asc" },
    select: { index: true, startMs: true, endMs: true, text: true },
  });
}

export const isUploadedSource = (source: string | null | undefined) => !!source?.startsWith("upload:");
