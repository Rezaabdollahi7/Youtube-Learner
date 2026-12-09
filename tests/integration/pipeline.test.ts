import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/errors";
import { PostgresJobQueue } from "@/lib/queue/postgres";
import { TransientJobError } from "@/lib/queue/types";
import { AiError } from "@/lib/ai/errors";
import { UnconfiguredTranscriptProvider } from "@/lib/transcript";
import { SupadataTranscriptProvider } from "@/lib/transcript/providers/supadata";
import { supadataMockConfig, type SupadataMockScenario } from "@/lib/transcript/providers/supadata-mock";
import type { TranscriptProvider } from "@/lib/transcript/types";
import { runAnalysis } from "@/services/analysis/pipeline";
import { fakeAi } from "../fakes/ai";
import { db, fakeMetadata, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

async function seedVideo(youtubeId = "aircAruvnKk") {
  const user = await makeUser();
  return db.video.create({
    data: { youtubeId, title: youtubeId, analysis: { create: {} }, users: { create: { userId: user.id } } },
  });
}

const deps = (over = {}) => ({
  db,
  metadata: fakeMetadata({ title: "Neural networks", durationSec: 1_100 }),
  transcript: new UnconfiguredTranscriptProvider() as TranscriptProvider,
  ai: () => fakeAi(),
  maxDurationSec: 7_200,
  ...over,
});

/** The Supadata adapter talking to the fixture-backed mock (documented response shapes). */
const supadataMock = (scenario: SupadataMockScenario) =>
  new SupadataTranscriptProvider({
    baseUrl: "https://api.supadata.ai/v1",
    mode: "native",
    requestTimeoutMs: 5_000,
    jobTimeoutMs: 60_000,
    ...supadataMockConfig(scenario),
    apiKey: "mock",
    sleep: async () => {},
  });

const state = (videoId: string) => db.videoAnalysis.findUniqueOrThrow({ where: { videoId } });
const ctx = { attempt: 1, maxAttempts: 3 };

describe("runAnalysis", () => {
  it("stores metadata, advances to EXTRACTING_TRANSCRIPT and fails clearly without a transcript source", async () => {
    const video = await seedVideo();
    await runAnalysis(video.id, ctx, deps());
    const v = await db.video.findUniqueOrThrow({ where: { id: video.id }, include: { analysis: true } });
    expect(v).toMatchObject({ title: "Neural networks", durationSec: 1_100 });
    expect(v.analysis).toMatchObject({
      status: "FAILED",
      failedStep: "EXTRACTING_TRANSCRIPT",
      errorCode: "TRANSCRIPT_SOURCE_NOT_CONFIGURED",
      attempts: 1,
    });
  });

  it("rejects videos over the duration limit at the metadata step", async () => {
    const video = await seedVideo();
    await runAnalysis(video.id, ctx, deps({ maxDurationSec: 600 }));
    expect(await db.videoAnalysis.findUniqueOrThrow({ where: { videoId: video.id } })).toMatchObject({
      status: "FAILED",
      failedStep: "FETCHING_METADATA",
      errorCode: "VIDEO_TOO_LONG",
    });
  });

  it("asks the queue to retry transient failures, and gives up on the last attempt", async () => {
    const video = await seedVideo();
    const flaky = fakeMetadata(new AppError("METADATA_UNAVAILABLE", { transient: true }));
    await expect(runAnalysis(video.id, ctx, deps({ metadata: flaky }))).rejects.toBeInstanceOf(TransientJobError);
    expect((await db.videoAnalysis.findUniqueOrThrow({ where: { videoId: video.id } })).status).toBe("FETCHING_METADATA");

    await runAnalysis(video.id, { attempt: 3, maxAttempts: 3 }, deps({ metadata: flaky }));
    expect(await db.videoAnalysis.findUniqueOrThrow({ where: { videoId: video.id } })).toMatchObject({
      status: "FAILED",
      errorCode: "METADATA_UNAVAILABLE",
    });
  });

  it("does nothing for an already completed analysis", async () => {
    const video = await seedVideo();
    await db.videoAnalysis.update({ where: { videoId: video.id }, data: { status: "COMPLETED" } });
    const m = fakeMetadata();
    await runAnalysis(video.id, ctx, deps({ metadata: m }));
    expect(m.get).not.toHaveBeenCalled();
  });
});

describe("runAnalysis with the Supadata mock and a fake AI", () => {
  it.each(["transcript", "async"] as const)("completes end to end (%s response)", async (scenario) => {
    const video = await seedVideo();
    await runAnalysis(video.id, ctx, deps({ transcript: supadataMock(scenario) }));

    const v = await db.video.findUniqueOrThrow({
      where: { id: video.id },
      include: { analysis: true, segments: { orderBy: { index: "asc" } }, chapters: { orderBy: { index: "asc" } }, vocabulary: true },
    });
    expect(v.analysis).toMatchObject({ status: "COMPLETED", progress: 100, model: "fake-model", promptVersion: "analysis-v1.2", errorCode: null });
    expect(v).toMatchObject({ transcriptSource: "supadata-mock", language: "en", durationSec: 1_100 });
    expect(v.segments.length).toBeGreaterThan(5);
    expect(v.segments.map((s) => s.index)).toEqual(v.segments.map((_, i) => i));
    expect(v.chapters[0]!.startMs).toBe(0);
    expect(v.chapters.at(-1)!.endMs).toBe(1_100_000);
    expect(v.vocabulary.map((x) => x.term).sort()).toEqual(["Spaced Repetition", "cramming", "get to the bottom of", "rule of thumb"]);
    expect(v.analysis!.overview).toMatchObject({ level: "BEGINNER" });
  });

  it("estimates the duration from the transcript when metadata has none (oEmbed)", async () => {
    const video = await seedVideo();
    await runAnalysis(video.id, ctx, deps({ transcript: supadataMock("transcript"), metadata: fakeMetadata({ durationSec: null }) }));
    const v = await db.video.findUniqueOrThrow({ where: { id: video.id }, include: { chapters: true } });
    expect(v.durationSec).toBe(209);
    expect(Math.max(...v.chapters.map((c) => c.endMs))).toBeLessThanOrEqual(209_000);
  });

  it.each([
    ["unavailable", "NO_TRANSCRIPT"],
    ["non-english", "NON_ENGLISH_TRANSCRIPT"],
    ["quota", "TRANSCRIPT_QUOTA_EXCEEDED"],
    ["invalid", "TRANSCRIPT_SERVICE_ERROR"],
  ] as const)("fails permanently at the transcript step: %s → %s", async (scenario, code) => {
    const video = await seedVideo();
    await runAnalysis(video.id, ctx, deps({ transcript: supadataMock(scenario) }));
    expect(await state(video.id)).toMatchObject({ status: "FAILED", failedStep: "EXTRACTING_TRANSCRIPT", errorCode: code });
    expect(await db.transcriptSegment.count({ where: { videoId: video.id } })).toBe(0);
  });

  it.each(["rate-limit", "server-error"] as const)("retries %s through the queue, then fails as TRANSCRIPT_SERVICE_BUSY", async (scenario) => {
    const video = await seedVideo();
    await expect(runAnalysis(video.id, ctx, deps({ transcript: supadataMock(scenario) }))).rejects.toBeInstanceOf(TransientJobError);
    await runAnalysis(video.id, { attempt: 3, maxAttempts: 3 }, deps({ transcript: supadataMock(scenario) }));
    expect(await state(video.id)).toMatchObject({ status: "FAILED", errorCode: "TRANSCRIPT_SERVICE_BUSY" });
  });

  it("keeps the stored transcript when the AI step fails, and reuses it on retry", async () => {
    const video = await seedVideo();
    const transcript = supadataMock("transcript");
    const fetchSpy = vi.spyOn(transcript, "fetch");
    const missingKey = () => {
      throw new AiError("NOT_CONFIGURED", "no key");
    };
    await runAnalysis(video.id, ctx, deps({ transcript, ai: missingKey }));
    expect(await state(video.id)).toMatchObject({ status: "FAILED", failedStep: "ANALYZING", errorCode: "AI_NOT_CONFIGURED" });
    const stored = await db.transcriptSegment.count({ where: { videoId: video.id } });
    expect(stored).toBeGreaterThan(0);

    await db.videoAnalysis.update({ where: { videoId: video.id }, data: { status: "PENDING" } });
    await runAnalysis(video.id, ctx, deps({ transcript }));
    expect((await state(video.id)).status).toBe("COMPLETED");
    expect(fetchSpy).toHaveBeenCalledTimes(1); // no second (paid) transcript request
    expect(await db.transcriptSegment.count({ where: { videoId: video.id } })).toBe(stored);
  });

  it("treats AI rate limits as transient and invalid AI output as a processing failure", async () => {
    const video = await seedVideo();
    const busy = () => fakeAi({ video_document: new AiError("RATE_LIMITED", "429") });
    await expect(runAnalysis(video.id, ctx, deps({ transcript: supadataMock("transcript"), ai: busy }))).rejects.toBeInstanceOf(
      TransientJobError,
    );
    await runAnalysis(video.id, { attempt: 3, maxAttempts: 3 }, deps({ transcript: supadataMock("transcript"), ai: busy }));
    expect(await state(video.id)).toMatchObject({ status: "FAILED", failedStep: "ANALYZING", errorCode: "AI_SERVICE_BUSY" });

    // A fresh video: the first one remembers its succeeded calls (call-cache.ts), timeline included.
    const other = await seedVideo("dQw4w9WgXcQ");
    const blocked = () => fakeAi({ video_timeline: new AiError("BLOCKED", "safety") });
    await runAnalysis(other.id, ctx, deps({ transcript: supadataMock("transcript"), ai: blocked }));
    expect(await state(other.id)).toMatchObject({ status: "FAILED", errorCode: "PROCESSING_FAILED" });
    expect(await db.videoChapter.count({ where: { videoId: other.id } })).toBe(0);
  });

  it("resumes a retried analysis from the AI calls that already succeeded", async () => {
    const video = await seedVideo();
    const transcript = supadataMock("transcript");
    const first = fakeAi({ video_vocabulary: new AiError("UPSTREAM", "no answer") });
    await expect(runAnalysis(video.id, ctx, deps({ transcript, ai: () => first }))).rejects.toBeInstanceOf(TransientJobError);
    expect(first.calls.sort()).toEqual(["video_document", "video_timeline", "video_vocabulary"]);

    const second = fakeAi();
    await runAnalysis(video.id, { attempt: 2, maxAttempts: 3 }, deps({ transcript, ai: () => second }));
    expect(await state(video.id)).toMatchObject({ status: "COMPLETED" });
    expect(second.calls).toEqual(["video_vocabulary"]); // only the call that failed is made again

    // Once completed the remembered calls are dropped: a fresh analysis asks the AI again.
    await db.videoAnalysis.update({ where: { videoId: video.id }, data: { status: "PENDING" } });
    const third = fakeAi();
    await runAnalysis(video.id, ctx, deps({ transcript, ai: () => third }));
    expect(third.calls).toHaveLength(3);
  });

  it("keeps the succeeded AI calls when an analysis fails for good, so a manual retry resumes", async () => {
    const video = await seedVideo();
    const transcript = supadataMock("transcript");
    const failing = fakeAi({ video_timeline: new AiError("UPSTREAM", "no answer") });
    await runAnalysis(video.id, { attempt: 3, maxAttempts: 3 }, deps({ transcript, ai: () => failing }));
    expect(await state(video.id)).toMatchObject({ status: "FAILED", errorCode: "AI_SERVICE_BUSY" });

    await db.videoAnalysis.update({ where: { videoId: video.id }, data: { status: "PENDING" } }); // «تلاش دوباره»
    const retry = fakeAi();
    await runAnalysis(video.id, ctx, deps({ transcript, ai: () => retry }));
    expect(await state(video.id)).toMatchObject({ status: "COMPLETED" });
    expect(retry.calls).toEqual(["video_timeline"]);
  });
});

describe("PostgresJobQueue", () => {
  it("claims each job exactly once under concurrency, in runAt order", async () => {
    const q = new PostgresJobQueue(db);
    for (let i = 0; i < 5; i++) await q.enqueue("analyze-video", { videoId: `v${i}` });
    await q.enqueue("analyze-video", { videoId: "later" }, { delayMs: 60_000 });
    const claimed = await Promise.all(Array.from({ length: 8 }, () => q.claim()));
    const ids = claimed.filter(Boolean).map((j) => (j!.payload as { videoId: string }).videoId);
    expect(ids.sort()).toEqual(["v0", "v1", "v2", "v3", "v4"]);
    expect(await q.claim()).toBeNull(); // the delayed one is not due yet
  });

  it("re-queues with backoff while attempts remain, then fails", async () => {
    const q = new PostgresJobQueue(db);
    await q.enqueue("analyze-video", { videoId: "x" }, { maxAttempts: 2 });
    let job = (await q.claim())!;
    expect(await q.fail(job, "boom", true)).toBe(true);
    const row = await db.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(row.status).toBe("queued");
    expect(row.runAt.getTime()).toBeGreaterThan(Date.now());

    await db.job.update({ where: { id: job.id }, data: { runAt: new Date() } });
    job = (await q.claim())!;
    expect(job.attempts).toBe(2);
    expect(await q.fail(job, "boom", true)).toBe(false);
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("failed");
  });

  it("recovers jobs locked by a crashed worker", async () => {
    const q = new PostgresJobQueue(db);
    await q.enqueue("analyze-video", { videoId: "x" });
    const job = (await q.claim())!;
    await db.job.update({ where: { id: job.id }, data: { lockedAt: new Date(Date.now() - 60 * 60_000) } });
    expect(await q.recoverStale()).toBe(1);
    expect((await q.claim())?.id).toBe(job.id);
  });

  it("a heartbeat keeps a long-running job from being taken for a crashed one", async () => {
    const q = new PostgresJobQueue(db);
    await q.enqueue("analyze-video", { videoId: "x" });
    const job = (await q.claim())!;
    await db.job.update({ where: { id: job.id }, data: { lockedAt: new Date(Date.now() - 60 * 60_000) } });
    await q.heartbeat(job.id);
    expect(await q.recoverStale()).toBe(0);
    await q.complete(job.id);
    await q.heartbeat(job.id); // no effect once the job is done
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).lockedAt).toBeNull();
  });
});
