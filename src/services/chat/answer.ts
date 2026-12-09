import type { Prisma, PrismaClient } from "@prisma/client";
import { AiError } from "@/lib/ai/errors";
import type { AiProvider, ChatTurn } from "@/lib/ai/types";
import { AppError } from "@/lib/errors";
import { formatTimestamp } from "@/lib/utils/digits";
import { chapterSchema, overviewSchema } from "@/lib/validation/analysis";
import { chatSystemPrompt } from "@/prompts/chat/v1";
import { fromAiError } from "@/services/ai-errors";
import { getUserVideo } from "@/services/video/access";
import { validateCitations, type Citation } from "./citations";
import { buildChatContext } from "./context";

export interface ChatMessageDto {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations: Citation[];
  createdAt: string;
}

export type ChatEvent =
  | { type: "start"; userMessage: ChatMessageDto }
  | { type: "delta"; text: string }
  | { type: "done"; message: ChatMessageDto }
  | { type: "error"; code: string };

const HISTORY_MESSAGES = 8;

const toDto = (m: { id: string; role: "USER" | "ASSISTANT"; content: string; citations: Prisma.JsonValue; createdAt: Date }): ChatMessageDto => ({
  id: m.id,
  role: m.role === "USER" ? "user" : "assistant",
  content: m.content,
  citations: Array.isArray(m.citations) ? (m.citations as unknown as Citation[]) : [],
  createdAt: m.createdAt.toISOString(),
});

/** One conversation per user and video. */
async function conversationFor(db: PrismaClient, userId: string, videoId: string) {
  const existing = await db.chatConversation.findFirst({ where: { userId, videoId }, orderBy: { updatedAt: "desc" }, select: { id: true } });
  return existing ?? db.chatConversation.create({ data: { userId, videoId }, select: { id: true } });
}

export async function listChatMessages(db: PrismaClient, userId: string, videoId: string): Promise<ChatMessageDto[]> {
  const rows = await db.chatMessage.findMany({
    where: { conversation: { userId, videoId } },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
  return rows.map(toDto);
}

export async function clearChat(db: PrismaClient, userId: string, videoId: string) {
  await getUserVideo(db, userId, videoId);
  await db.chatConversation.deleteMany({ where: { userId, videoId } });
}

/** Loads what the tutor needs; 409 unless the analysis is complete. */
async function loadVideo(db: PrismaClient, userId: string, videoId: string) {
  const v = await getUserVideo(db, userId, videoId);
  if (v.analysis?.status !== "COMPLETED") throw new AppError("ANALYSIS_NOT_READY", { status: 409 });
  const [segments, chapters] = await Promise.all([
    db.transcriptSegment.findMany({ where: { videoId }, orderBy: { index: "asc" }, select: { startMs: true, endMs: true, text: true } }),
    db.videoChapter.findMany({ where: { videoId }, orderBy: { index: "asc" } }),
  ]);
  const overview = overviewSchema.safeParse(v.analysis.overview);
  const durationMs = Math.max((v.durationSec ?? 0) * 1000, segments.at(-1)?.endMs ?? 0);
  return {
    title: v.title,
    durationMs,
    overview: overview.success ? overview.data : null,
    chapters: chapters.map((c) => ({ ...c, keyPoints: chapterSchema.shape.keyPoints.safeParse(c.keyPoints).data ?? [] })),
    segments,
  };
}

/**
 * Answers one question about a video, streaming the reply. The question is stored first;
 * the answer is stored only once complete, with its [mm:ss] citations checked against the
 * transcript. If generation fails, the question is removed again so history stays consistent.
 */
export async function* answerQuestion(args: {
  db: PrismaClient;
  ai: () => AiProvider | Promise<AiProvider>;
  userId: string;
  videoId: string;
  question: string;
  currentMs: number | null;
  signal?: AbortSignal;
}): AsyncGenerator<ChatEvent> {
  const { db, userId, videoId } = args;
  const video = await loadVideo(db, userId, videoId);
  const conversation = await conversationFor(db, userId, videoId);
  const history = await db.chatMessage.findMany({
    where: { conversationId: conversation.id },
    orderBy: { createdAt: "desc" },
    take: HISTORY_MESSAGES,
    select: { role: true, content: true },
  });
  const userMessage = await db.chatMessage.create({ data: { conversationId: conversation.id, role: "USER", content: args.question } });
  let questionSettled = false;
  const removeQuestion = async () => {
    if (questionSettled) return;
    questionSettled = true;
    await db.chatMessage.delete({ where: { id: userMessage.id } }).catch(() => {});
  };

  let text = "";
  try {
    yield { type: "start", userMessage: toDto(userMessage) };
    try {
      const ai = await args.ai();
      const { context, excerpted } = buildChatContext(video, args.question, args.currentMs);
      const turns: ChatTurn[] = [
        ...history.reverse().map((m) => ({ role: m.role === "USER" ? ("user" as const) : ("assistant" as const), content: m.content })),
        {
          role: "user",
          content: args.currentMs !== null ? `(I am at ${formatTimestamp(args.currentMs)} in the video.)\n${args.question}` : args.question,
        },
      ];
      for await (const chunk of ai.streamText({ system: chatSystemPrompt(context, excerpted), purpose: "chat", prompt: turns, temperature: 0.3, signal: args.signal })) {
        text += chunk;
        yield { type: "delta", text: chunk };
      }
      if (!text.trim()) throw new AiError("INVALID_OUTPUT", "empty answer");
    } catch (err) {
      await removeQuestion();
      if (args.signal?.aborted) return;
      const code = err instanceof AiError ? fromAiError(err).code : err instanceof AppError ? err.code : "PROCESSING_FAILED";
      if (!(err instanceof AiError)) console.error("[chat] answer failed", err);
      yield { type: "error", code };
      return;
    }

    const { content, citations } = validateCitations(text, video.segments, video.durationMs);
    const saved = await db.chatMessage.create({
      data: { conversationId: conversation.id, role: "ASSISTANT", content, citations: citations as unknown as Prisma.InputJsonValue },
    });
    questionSettled = true;
    await db.chatConversation.update({ where: { id: conversation.id }, data: { updatedAt: new Date() } });
    yield { type: "done", message: toDto(saved) };
  } finally {
    // Reached without an answer when the consumer stopped early (client disconnected while the
    // generator was paused at a yield): the question must not stay behind without its answer.
    await removeQuestion();
  }
}
