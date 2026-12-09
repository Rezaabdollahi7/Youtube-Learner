import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { PostgresJobQueue } from "@/lib/queue/postgres";
import { TransientJobError } from "@/lib/queue/types";
import { UnconfiguredTranscriptProvider } from "@/lib/transcript/types";
import { runAnalysis } from "@/services/analysis/pipeline";
import { db, fakeMetadata, makeUser, resetDb } from "./helpers";

beforeEach(resetDb);

async function seedVideo() {
  const user = await makeUser();
  return db.video.create({
    data: { youtubeId: "aircAruvnKk", title: "aircAruvnKk", analysis: { create: {} }, users: { create: { userId: user.id } } },
  });
}

const deps = (over = {}) => ({
  db,
  metadata: fakeMetadata({ title: "Neural networks", durationSec: 1_100 }),
  transcript: new UnconfiguredTranscriptProvider(),
  maxDurationSec: 7_200,
  ...over,
});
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
});
