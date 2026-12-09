import { beforeEach, describe, expect, it } from "vitest";
import { AiError } from "@/lib/ai/errors";
import { AppError } from "@/lib/errors";
import { answerQuestion, clearChat, listChatMessages, type ChatEvent } from "@/services/chat/answer";
import { createNote, deleteNote, listNotes, updateNote } from "@/services/notes/notes";
import { getUserVideo } from "@/services/video/access";
import { loadWorkspace } from "@/services/workspace/load";
import { fakeAi } from "../fakes/ai";
import { db, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

async function seedCompleted(status: "COMPLETED" | "ANALYZING" = "COMPLETED") {
  const user = await makeUser();
  const video = await db.video.create({
    data: {
      youtubeId: "wsTest00001",
      title: "Three habits",
      durationSec: 120,
      transcriptSource: "upload:srt",
      analysis: {
        create: {
          status,
          overview: { titleFa: "سه عادت", descriptionFa: "توضیح", mainTopicFa: "یادگیری", objectiveFa: "هدف", level: "BEGINNER", learningValue: { score: 4, reasonFa: "مفید" } },
          summary: { mainIdeas: [{ textFa: "ایده", startMs: 10_000 }], concepts: [], examples: [], conclusionFa: "پایان" },
          keyTakeaways: [{ textFa: "نکته" }],
        },
      },
      users: { create: { userId: user.id } },
      segments: {
        createMany: {
          data: [
            { index: 0, startMs: 0, endMs: 10_000, text: "Welcome to the lesson." },
            { index: 1, startMs: 10_000, endMs: 60_000, text: "Active recall means testing yourself." },
            { index: 2, startMs: 60_000, endMs: 120_000, text: "Spaced repetition spreads reviews over time." },
          ],
        },
      },
      chapters: {
        createMany: {
          data: [
            { index: 0, startMs: 0, endMs: 60_000, titleEn: "Recall", titleFa: "یادآوری", explanationFa: "توضیح", keyPoints: ["الف"] },
            { index: 1, startMs: 60_000, endMs: 120_000, titleEn: "Spacing", titleFa: "فاصله", explanationFa: "توضیح", keyPoints: ["ب"] },
          ],
        },
      },
      vocabulary: {
        create: {
          term: "spaced repetition",
          category: "TECHNICAL",
          meaningFa: "تکرار فاصله‌دار",
          definitionEn: "reviewing over time",
          exampleEn: "I use spaced repetition.",
          contextFa: "عادت دوم",
          difficulty: "INTERMEDIATE",
          occurrenceMs: 60_000,
        },
      },
    },
  });
  return { user, video };
}

async function collect(gen: AsyncGenerator<ChatEvent>) {
  const events: ChatEvent[] = [];
  for await (const e of gen) events.push(e);
  return events;
}

describe("workspace loader", () => {
  it("loads everything the workspace renders, with the user's own notes and chat only", async () => {
    const { user, video } = await seedCompleted();
    const other = await makeUser("other");
    await db.userVideo.create({ data: { userId: other.id, videoId: video.id } });
    await createNote(db, user.id, video.id, { content: "mine", timestampMs: 5_000 });
    await createNote(db, other.id, video.id, { content: "theirs" });

    const data = await loadWorkspace(db, user.id, await getUserVideo(db, user.id, video.id));
    expect(data.video).toMatchObject({ youtubeId: "wsTest00001", durationMs: 120_000, transcriptSource: "upload:srt" });
    expect(data.overview?.titleFa).toBe("سه عادت");
    expect(data.summary?.mainIdeas).toHaveLength(1);
    expect(data.takeaways).toEqual([{ textFa: "نکته" }]);
    expect(data.chapters.map((c) => c.keyPoints)).toEqual([["الف"], ["ب"]]);
    expect(data.vocabulary[0]).toMatchObject({ term: "spaced repetition", occurrenceMs: 60_000 });
    expect(data.segments).toHaveLength(3);
    expect(data.notes.map((n) => n.content)).toEqual(["mine"]);
  });
});

describe("notes", () => {
  it("creates, orders by time, updates and deletes", async () => {
    const { user, video } = await seedCompleted();
    await createNote(db, user.id, video.id, { content: "later", timestampMs: 90_000 });
    await createNote(db, user.id, video.id, { content: "no time" });
    const early = await createNote(db, user.id, video.id, { content: "early", timestampMs: 1_000 });
    expect((await listNotes(db, user.id, video.id)).map((n) => n.content)).toEqual(["early", "later", "no time"]);

    expect((await updateNote(db, user.id, video.id, early.id, { content: "edited" })).content).toBe("edited");
    await deleteNote(db, user.id, video.id, early.id);
    expect((await listNotes(db, user.id, video.id)).map((n) => n.content)).toEqual(["later", "no time"]);
  });

  it("404s for another user's notes and for videos the user does not have", async () => {
    const { user, video } = await seedCompleted();
    const note = await createNote(db, user.id, video.id, { content: "x" });
    const other = await makeUser("other");
    await expect(createNote(db, other.id, video.id, { content: "y" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(updateNote(db, other.id, video.id, note.id, { content: "z" })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(deleteNote(db, other.id, video.id, note.id)).rejects.toBeInstanceOf(AppError);
    expect((await listNotes(db, user.id, video.id))[0]!.content).toBe("x");
  });
});

describe("chat", () => {
  const ask = (userId: string, videoId: string, ai = fakeAi(), question = "دقیقهٔ ۱ چه گفت؟") =>
    collect(answerQuestion({ db, ai: () => ai, userId, videoId, question, currentMs: 30_000 }));

  it("streams an answer grounded in the transcript and stores both messages with validated citations", async () => {
    const { user, video } = await seedCompleted();
    const ai = fakeAi({}, { chunks: ["تکرار فاصله‌دار ", "یعنی مرور در طول زمان [1:05]", " و زمان ساختگی [9:59]."] });
    const events = await ask(user.id, video.id, ai);

    expect(events.map((e) => e.type)).toEqual(["start", "delta", "delta", "delta", "done"]);
    const done = events.at(-1) as Extract<ChatEvent, { type: "done" }>;
    expect(done.message.content).toBe("تکرار فاصله‌دار یعنی مرور در طول زمان [1:00] و زمان ساختگی.");
    expect(done.message.citations).toEqual([{ startMs: 60_000, quote: "Spaced repetition spreads reviews over time." }]);

    // The model saw the transcript, the chapters and where the learner is.
    expect(ai.streamed[0]!.system).toContain("[1:00] Spaced repetition spreads reviews over time.");
    expect(ai.streamed[0]!.system).toContain("Spacing / فاصله");
    expect(JSON.stringify(ai.streamed[0]!.prompt)).toContain("I am at 0:30");

    const stored = await listChatMessages(db, user.id, video.id);
    expect(stored.map((m) => m.role)).toEqual(["user", "assistant"]);
  });

  it("sends earlier messages as history", async () => {
    const { user, video } = await seedCompleted();
    await ask(user.id, video.id, fakeAi({}, { chunks: ["اولی"] }), "سؤال اول");
    const ai = fakeAi({}, { chunks: ["دومی"] });
    await ask(user.id, video.id, ai, "سؤال دوم");
    const turns = ai.streamed[0]!.prompt as { role: string; content: string }[];
    expect(turns.map((t) => t.role)).toEqual(["user", "assistant", "user"]);
    expect(turns[0]!.content).toBe("سؤال اول");
  });

  it("removes the question again when the AI fails, and reports a Persian error code", async () => {
    const { user, video } = await seedCompleted();
    const events = await ask(user.id, video.id, fakeAi({}, { chunks: ["partial"], error: new AiError("RATE_LIMITED", "429") }));
    expect(events.at(-1)).toEqual({ type: "error", code: "AI_SERVICE_BUSY" });
    expect(await listChatMessages(db, user.id, video.id)).toEqual([]);

    const missing = await collect(
      answerQuestion({
        db,
        ai: () => {
          throw new AiError("NOT_CONFIGURED", "no key");
        },
        userId: user.id,
        videoId: video.id,
        question: "?",
        currentMs: null,
      }),
    );
    expect(missing.at(-1)).toEqual({ type: "error", code: "AI_NOT_CONFIGURED" });
  });

  it("removes the question when the client disconnects mid-answer", async () => {
    const { user, video } = await seedCompleted();
    const gen = answerQuestion({ db, ai: () => fakeAi({}, { chunks: ["a", "b", "c"] }), userId: user.id, videoId: video.id, question: "?", currentMs: null });
    expect((await gen.next()).value).toMatchObject({ type: "start" });
    expect((await gen.next()).value).toEqual({ type: "delta", text: "a" });
    expect(await listChatMessages(db, user.id, video.id)).toHaveLength(1);
    await gen.return(undefined); // what the route does when the response stream is cancelled
    expect(await listChatMessages(db, user.id, video.id)).toEqual([]);
  });

  it("refuses videos whose analysis is not ready, and other users' videos", async () => {
    const { user, video } = await seedCompleted("ANALYZING");
    await expect(ask(user.id, video.id)).rejects.toMatchObject({ code: "ANALYSIS_NOT_READY", status: 409 });
    const stranger = await makeUser("stranger");
    await expect(ask(stranger.id, video.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("keeps conversations per user and clears only the user's own", async () => {
    const { user, video } = await seedCompleted();
    const other = await makeUser("other");
    await db.userVideo.create({ data: { userId: other.id, videoId: video.id } });
    await ask(user.id, video.id);
    await ask(other.id, video.id);
    await clearChat(db, user.id, video.id);
    expect(await listChatMessages(db, user.id, video.id)).toEqual([]);
    expect(await listChatMessages(db, other.id, video.id)).toHaveLength(2);
  });
});
