import type { PrismaClient } from "@prisma/client";
import { chapterSchema, overviewSchema, summarySchema, takeawaysSchema, type Chapter, type Overview, type Summary, type Takeaway, type VocabularyItemData } from "@/lib/validation/analysis";
import { listChatMessages, type ChatMessageDto } from "@/services/chat/answer";
import { listNotes, type NoteDto } from "@/services/notes/notes";
import type { UserVideoDetail } from "@/services/video/access";

export interface WorkspaceData {
  video: { id: string; youtubeId: string; title: string; channelTitle: string | null; durationMs: number; transcriptSource: string | null };
  overview: Overview | null;
  summary: Summary | null;
  takeaways: Takeaway[];
  chapters: (Chapter & { index: number })[];
  vocabulary: (VocabularyItemData & { id: string })[];
  segments: { index: number; startMs: number; endMs: number; text: string }[];
  notes: NoteDto[];
  messages: ChatMessageDto[];
}

/** Everything the learning workspace renders, in one round of queries, for a completed analysis. */
export async function loadWorkspace(db: PrismaClient, userId: string, video: UserVideoDetail): Promise<WorkspaceData> {
  const videoId = video.id;
  const [analysis, chapters, vocabulary, segments, notes, messages] = await Promise.all([
    db.videoAnalysis.findUnique({ where: { videoId }, select: { overview: true, summary: true, keyTakeaways: true } }),
    db.videoChapter.findMany({ where: { videoId }, orderBy: { index: "asc" } }),
    db.vocabularyItem.findMany({ where: { videoId }, orderBy: { occurrenceMs: "asc" } }),
    db.transcriptSegment.findMany({ where: { videoId }, orderBy: { index: "asc" }, select: { index: true, startMs: true, endMs: true, text: true } }),
    listNotes(db, userId, videoId),
    listChatMessages(db, userId, videoId),
  ]);
  const durationMs = Math.max((video.durationSec ?? 0) * 1000, segments.at(-1)?.endMs ?? 0, chapters.at(-1)?.endMs ?? 0);
  return {
    video: { id: videoId, youtubeId: video.youtubeId, title: video.title, channelTitle: video.channelTitle, durationMs, transcriptSource: video.transcriptSource },
    overview: overviewSchema.safeParse(analysis?.overview).data ?? null,
    summary: summarySchema.safeParse(analysis?.summary).data ?? null,
    takeaways: takeawaysSchema.safeParse(analysis?.keyTakeaways).data ?? [],
    chapters: chapters.map((c) => ({
      index: c.index,
      startMs: c.startMs,
      endMs: c.endMs,
      titleEn: c.titleEn,
      titleFa: c.titleFa,
      explanationFa: c.explanationFa,
      keyPoints: chapterSchema.shape.keyPoints.safeParse(c.keyPoints).data ?? [],
    })),
    vocabulary: vocabulary.map(({ videoId: _v, ...v }) => v),
    segments,
    notes,
    messages,
  };
}
