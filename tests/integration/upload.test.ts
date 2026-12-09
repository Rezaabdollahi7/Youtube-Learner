import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { UnconfiguredTranscriptProvider } from "@/lib/transcript";
import { SUBTITLE_MAX_BYTES } from "@/lib/transcript/subtitles";
import { runAnalysis } from "@/services/analysis/pipeline";
import { uploadSubtitles } from "@/services/transcript/upload";
import { fakeAi } from "../fakes/ai";
import { db, fakeMetadata, fakeQueue, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

const LINES = [
  "Welcome to this short lesson about writing clear emails at work.",
  "First, put the main request in the subject line so people know what you need.",
  "Second, keep paragraphs short; nobody wants to read a wall of text.",
  "Third, end with a clear next step and a deadline, if there is one.",
  "As a rule of thumb, read it out loud before you hit send.",
  "That's it for today. Thanks for watching and see you next time.",
];
const pad = (n: number) => String(n).padStart(2, "0");
const srtTime = (s: number) => `00:${pad(Math.floor(s / 60))}:${pad(s % 60)},000`;
const srt = (lines = LINES, step = 8) =>
  lines.map((t, i) => `${i + 1}\n${srtTime(i * step)} --> ${srtTime(i * step + step - 1)}\n${t}\n`).join("\n");
const vtt = (lines = LINES) => `WEBVTT\n\n${lines.map((t, i) => `00:${pad(i * 8)}.000 --> 00:${pad(i * 8 + 7)}.500\n${t}\n`).join("\n")}`;
const bytes = (s: string) => new TextEncoder().encode(s);

let seq = 0;
async function seed(opts: { errorCode?: string; status?: "FAILED" | "COMPLETED" | "ANALYZING"; durationSec?: number | null } = {}) {
  const user = await makeUser();
  const video = await db.video.create({
    data: {
      youtubeId: `upl${String(++seq).padStart(8, "0")}`,
      title: "Clear emails",
      durationSec: opts.durationSec === undefined ? 60 : opts.durationSec,
      analysis: { create: { status: opts.status ?? "FAILED", errorCode: opts.errorCode ?? "NO_TRANSCRIPT", failedStep: "EXTRACTING_TRANSCRIPT" } },
      users: { create: { userId: user.id } },
    },
  });
  return { user, video };
}
const deps = () => ({ db, queue: fakeQueue(), maxDurationSec: 7_200 });

async function expectAppError(p: Promise<unknown>, code: string, status?: number) {
  const err = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(err).toBeInstanceOf(AppError);
  expect(err).toMatchObject({ code, ...(status && { status }) });
  return err as AppError;
}

describe("uploadSubtitles", () => {
  it("stores a valid SRT, restarts the analysis, and the pipeline then uses it without a transcript provider", async () => {
    const { user, video } = await seed();
    const d = deps();
    const r = await uploadSubtitles(user.id, video.id, { name: "lesson.srt", bytes: bytes(srt()) }, d);
    expect(r).toMatchObject({ format: "srt" });
    expect(d.queue.enqueue).toHaveBeenCalledWith("analyze-video", { videoId: video.id });

    const v = await db.video.findUniqueOrThrow({ where: { id: video.id }, include: { analysis: true, segments: true } });
    expect(v).toMatchObject({ transcriptSource: "upload:srt", transcriptUploadedById: user.id, language: "en" });
    expect(v.analysis).toMatchObject({ status: "PENDING", errorCode: null, failedStep: null });
    expect(v.segments.length).toBe(r.segments);

    const transcript = new UnconfiguredTranscriptProvider();
    const fetchSpy = vi.spyOn(transcript, "fetch");
    await runAnalysis(video.id, { attempt: 1, maxAttempts: 3 }, { db, metadata: fakeMetadata({ durationSec: 60 }), transcript, ai: () => fakeAi(), maxDurationSec: 7_200 });
    expect(fetchSpy).not.toHaveBeenCalled();
    const done = await db.video.findUniqueOrThrow({ where: { id: video.id }, include: { analysis: true, vocabulary: true } });
    expect(done.analysis!.status).toBe("COMPLETED");
    expect(done.vocabulary.map((x) => x.term)).toEqual(["rule of thumb"]);
  });

  it("accepts VTT and UTF-16 (BOM) files", async () => {
    const { user, video } = await seed();
    expect((await uploadSubtitles(user.id, video.id, { name: "a.vtt", bytes: bytes(vtt()) }, deps())).format).toBe("vtt");

    const second = await seed({ errorCode: "TRANSCRIPT_SOURCE_NOT_CONFIGURED" });
    const utf16 = new Uint8Array([0xff, 0xfe, ...new Uint8Array(Uint16Array.from(srt(), (c) => c.charCodeAt(0)).buffer)]);
    expect((await uploadSubtitles(second.user.id, second.video.id, { name: "b.srt", bytes: utf16 }, deps())).format).toBe("srt");
  });

  it("is only allowed after a failure that subtitles can fix", async () => {
    for (const s of [{ status: "COMPLETED" as const }, { status: "ANALYZING" as const }, { errorCode: "VIDEO_PRIVATE" }]) {
      await resetDb();
      const { user, video } = await seed(s);
      await expectAppError(uploadSubtitles(user.id, video.id, { name: "a.srt", bytes: bytes(srt()) }, deps()), "UPLOAD_NOT_ALLOWED", 409);
    }
  });

  it("hides other users' videos (404) and never touches them", async () => {
    const { video } = await seed();
    const stranger = await makeUser("stranger");
    await expectAppError(uploadSubtitles(stranger.id, video.id, { name: "a.srt", bytes: bytes(srt()) }, deps()), "NOT_FOUND", 404);
    expect(await db.transcriptSegment.count()).toBe(0);
  });

  it.each([
    ["malformed timing", "a.srt", srt().replace("00:00:08,000 --> 00:00:15,000", "00:00:08 -> 15"), "INVALID_SUBTITLE_FILE"],
    ["wrong extension", "a.txt", srt(), "INVALID_SUBTITLE_FILE"],
    ["empty", "a.srt", "", "INVALID_SUBTITLE_FILE"],
    ["too short to analyse", "a.srt", srt(["Hi there.", "Okay.", "Bye now."]), "TRANSCRIPT_TOO_SHORT"],
    ["not English", "a.srt", srt(LINES.map((_, i) => `جملهٔ شمارهٔ ${i} این درس فارسی است و برای آزمودن بررسی زبان نوشته شده است.`)), "NON_ENGLISH_TRANSCRIPT"],
    ["longer than the video", "a.srt", srt(LINES, 30), "INVALID_SUBTITLE_FILE"],
  ])("rejects %s without storing anything", async (_name, fileName, content, code) => {
    const { user, video } = await seed();
    const d = deps();
    const err = await expectAppError(uploadSubtitles(user.id, video.id, { name: fileName, bytes: bytes(content) }, d), code);
    if (code === "INVALID_SUBTITLE_FILE") expect(err.issues?.length).toBeGreaterThan(0);
    expect(await db.transcriptSegment.count()).toBe(0);
    expect(await db.videoAnalysis.findUniqueOrThrow({ where: { videoId: video.id } })).toMatchObject({ status: "FAILED", errorCode: "NO_TRANSCRIPT" });
    expect(d.queue.enqueue).not.toHaveBeenCalled();
  });

  it("rejects files over the size limit", async () => {
    const { user, video } = await seed();
    await expectAppError(
      uploadSubtitles(user.id, video.id, { name: "a.srt", bytes: new Uint8Array(SUBTITLE_MAX_BYTES + 1) }, deps()),
      "SUBTITLE_FILE_TOO_LARGE",
      413,
    );
  });

  it("lets only one of two concurrent uploads restart the analysis", async () => {
    const { user, video } = await seed();
    const d = deps();
    const results = await Promise.allSettled([
      uploadSubtitles(user.id, video.id, { name: "a.srt", bytes: bytes(srt()) }, d),
      uploadSubtitles(user.id, video.id, { name: "b.vtt", bytes: bytes(vtt()) }, d),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(d.queue.enqueue).toHaveBeenCalledTimes(1);
  });
});
