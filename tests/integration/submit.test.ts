import { beforeEach, describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { getAnalysisStatus, getUserVideo, retryAnalysis } from "@/services/video/access";
import { submitVideo } from "@/services/video/submit";
import { db, fakeMetadata, fakeQueue, makeUser, resetDb } from "./helpers";

const URL1 = "https://www.youtube.com/watch?v=aircAruvnKk";

beforeEach(resetDb);

function deps(over: Partial<Parameters<typeof submitVideo>[2]> = {}) {
  return { db, queue: fakeQueue(), metadata: fakeMetadata(), dailyLimit: 20, ...over };
}

describe("submitVideo", () => {
  it("creates video, analysis, history entry and enqueues one job", async () => {
    const user = await makeUser();
    const d = deps();
    const r = await submitVideo(user.id, URL1, d);
    expect(r.started).toBe(true);
    const video = await db.video.findUniqueOrThrow({ where: { id: r.videoId }, include: { analysis: true, users: true } });
    expect(video).toMatchObject({ youtubeId: "aircAruvnKk", title: "A talk", durationSec: 600 });
    expect(video.analysis?.status).toBe("PENDING");
    expect(video.users.map((u) => u.userId)).toEqual([user.id]);
    expect(d.queue.enqueue).toHaveBeenCalledWith("analyze-video", { videoId: r.videoId });
  });

  it("rejects invalid URLs before any I/O", async () => {
    const user = await makeUser();
    const d = deps();
    await expect(submitVideo(user.id, "https://vimeo.com/1", d)).rejects.toMatchObject({ code: "INVALID_URL" });
    expect(d.metadata.get).not.toHaveBeenCalled();
  });

  it.each(["VIDEO_PRIVATE", "VIDEO_NOT_FOUND"] as const)("reports %s immediately and stores nothing", async (code) => {
    const user = await makeUser();
    await expect(submitVideo(user.id, URL1, deps({ metadata: fakeMetadata(new AppError(code, { status: 422 })) }))).rejects.toMatchObject({ code });
    expect(await db.video.count()).toBe(0);
  });

  it("proceeds when the metadata check fails transiently (worker retries later)", async () => {
    const user = await makeUser();
    const r = await submitVideo(user.id, URL1, deps({ metadata: fakeMetadata(new AppError("METADATA_UNAVAILABLE", { transient: true })) }));
    expect(r.started).toBe(true);
    expect((await db.video.findUniqueOrThrow({ where: { id: r.videoId } })).title).toBe("aircAruvnKk");
  });

  it("rejects live streams", async () => {
    const user = await makeUser();
    await expect(submitVideo(user.id, URL1, deps({ metadata: fakeMetadata({ isLive: true }) }))).rejects.toMatchObject({ code: "VIDEO_LIVE" });
  });

  it("is idempotent for the same user and URL variants", async () => {
    const user = await makeUser();
    const d = deps();
    const a = await submitVideo(user.id, URL1, d);
    const b = await submitVideo(user.id, "https://youtu.be/aircAruvnKk?t=5", d);
    expect(b).toEqual({ videoId: a.videoId, started: false });
    expect(d.queue.enqueue).toHaveBeenCalledTimes(1);
    expect(await db.userVideo.count()).toBe(1);
  });

  it("shares a completed analysis with a second user without re-running it", async () => {
    const [alice, bob] = [await makeUser("alice"), await makeUser("bob")];
    const d = deps();
    const a = await submitVideo(alice.id, URL1, d);
    await db.videoAnalysis.update({ where: { videoId: a.videoId }, data: { status: "COMPLETED" } });
    const b = await submitVideo(bob.id, URL1, d);
    expect(b).toEqual({ videoId: a.videoId, started: false });
    expect(d.queue.enqueue).toHaveBeenCalledTimes(1);
  });

  it("enforces the daily quota", async () => {
    const user = await makeUser();
    const d = deps({ dailyLimit: 1 });
    await submitVideo(user.id, URL1, d);
    await expect(submitVideo(user.id, "https://youtu.be/dQw4w9WgXcQ", d)).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
  });

  it("marks the analysis FAILED if enqueueing fails", async () => {
    const user = await makeUser();
    const queue = fakeQueue();
    queue.enqueue.mockRejectedValue(new Error("db down"));
    await expect(submitVideo(user.id, URL1, deps({ queue }))).rejects.toMatchObject({ code: "PROCESSING_FAILED" });
    expect((await db.videoAnalysis.findFirstOrThrow()).status).toBe("FAILED");
  });
});

describe("access control", () => {
  it("never shows one user's video to another, even with the id", async () => {
    const [alice, mallory] = [await makeUser("alice"), await makeUser("mallory")];
    const { videoId } = await submitVideo(alice.id, URL1, deps());
    await expect(getUserVideo(db, alice.id, videoId)).resolves.toMatchObject({ id: videoId });
    await expect(getUserVideo(db, mallory.id, videoId)).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    await expect(getAnalysisStatus(db, mallory.id, videoId)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(retryAnalysis(db, fakeQueue(), mallory.id, videoId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("retries only failed analyses with a retryable error", async () => {
    const user = await makeUser();
    const { videoId } = await submitVideo(user.id, URL1, deps());
    const queue = fakeQueue();
    await expect(retryAnalysis(db, queue, user.id, videoId)).rejects.toMatchObject({ code: "NOT_RETRYABLE" });

    await db.videoAnalysis.update({ where: { videoId }, data: { status: "FAILED", errorCode: "VIDEO_PRIVATE" } });
    await expect(retryAnalysis(db, queue, user.id, videoId)).rejects.toMatchObject({ code: "NOT_RETRYABLE" });

    await db.videoAnalysis.update({ where: { videoId }, data: { status: "FAILED", errorCode: "METADATA_UNAVAILABLE", failedStep: "FETCHING_METADATA" } });
    expect((await getAnalysisStatus(db, user.id, videoId)).retryable).toBe(true);
    await retryAnalysis(db, queue, user.id, videoId);
    expect(queue.enqueue).toHaveBeenCalledOnce();
    expect(await db.videoAnalysis.findUniqueOrThrow({ where: { videoId } })).toMatchObject({ status: "PENDING", errorCode: null, failedStep: null });
  });

  it("enqueues once when retry is pressed twice at the same time", async () => {
    const user = await makeUser();
    const { videoId } = await submitVideo(user.id, URL1, deps());
    await db.videoAnalysis.update({ where: { videoId }, data: { status: "FAILED", errorCode: "METADATA_UNAVAILABLE" } });
    const queue = fakeQueue();
    const results = await Promise.allSettled([retryAnalysis(db, queue, user.id, videoId), retryAnalysis(db, queue, user.id, videoId)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({ reason: { code: "NOT_RETRYABLE" } });
    expect(queue.enqueue).toHaveBeenCalledOnce();
  });
});
