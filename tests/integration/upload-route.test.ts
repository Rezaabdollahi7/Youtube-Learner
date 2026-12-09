import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, makeUser, resetDb } from "./helpers";

// The route's collaborators that need a running Next server: the session and the queue.
const session = vi.hoisted(() => ({ user: null as null | { id: string; email: string; name: null } }));
const enqueue = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/queue", () => ({ getQueue: () => ({ driver: "fake", enqueue }) }));

const { POST } = await import("@/app/api/videos/[id]/transcript/route");

beforeEach(async () => {
  await resetDb();
  enqueue.mockClear();
  session.user = null;
});

const srt = [
  "Welcome to this short lesson about writing clear emails at work.",
  "First, put the main request in the subject line so people know what you need.",
  "Second, keep paragraphs short; nobody wants to read a wall of text.",
  "Third, end with a clear next step and a deadline, if there is one.",
  "As a rule of thumb, read it out loud before you hit send.",
]
  .map((t, i) => `${i + 1}\n00:00:${String(i * 8).padStart(2, "0")},000 --> 00:00:${String(i * 8 + 7).padStart(2, "0")},000\n${t}\n`)
  .join("\n");

async function seed() {
  const user = await makeUser();
  const video = await db.video.create({
    data: {
      youtubeId: "routeTest01",
      title: "t",
      durationSec: 60,
      analysis: { create: { status: "FAILED", errorCode: "NO_TRANSCRIPT" } },
      users: { create: { userId: user.id } },
    },
  });
  session.user = { id: user.id, email: user.email, name: null };
  return video;
}

function post(videoId: string, body: BodyInit, headers: Record<string, string> = {}) {
  return POST(new Request(`http://localhost/api/videos/${videoId}/transcript`, { method: "POST", body, headers }), {
    params: Promise.resolve({ id: videoId }),
  });
}
const form = (content: string, name = "lesson.srt") => {
  const f = new FormData();
  f.set("file", new File([content], name, { type: "application/x-subrip" }));
  return f;
};

describe("POST /api/videos/[id]/transcript", () => {
  it("requires a session", async () => {
    const res = await post("cmxxxxxxxxxxxxxxxxxxxxxxx", form(srt));
    expect(res.status).toBe(401);
  });

  it("accepts a valid multipart upload and queues the analysis", async () => {
    const video = await seed();
    const res = await post(video.id, form(srt));
    expect(res.status).toBe(202);
    expect(await res.json()).toMatchObject({ ok: true, format: "srt" });
    expect(enqueue).toHaveBeenCalledWith("analyze-video", { videoId: video.id });
  });

  it("returns Persian, line-numbered issues for a malformed file", async () => {
    const video = await seed();
    const res = await post(video.id, form(srt.replace("00:00:08,000 --> 00:00:15,000", "garbage")));
    expect(res.status).toBe(422);
    const body = (await res.json()) as { error: { code: string; message: string; issues: string[] } };
    expect(body.error.code).toBe("INVALID_SUBTITLE_FILE");
    expect(body.error.issues.join(" ")).toMatch(/خط/);
  });

  it("refuses an oversized body from Content-Length before reading it", async () => {
    const video = await seed();
    const res = await post(video.id, "x", { "content-length": String(5_000_000), "content-type": "multipart/form-data; boundary=x" });
    expect(res.status).toBe(413);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("SUBTITLE_FILE_TOO_LARGE");
  });

  it("rejects non-multipart bodies and a missing file field", async () => {
    const video = await seed();
    expect((await post(video.id, srt, { "content-type": "text/plain" })).status).toBe(400);
    expect((await post(video.id, new FormData())).status).toBe(400);
  });

  it("404s for malformed ids and for other users' videos", async () => {
    const video = await seed();
    expect((await post("not-a-cuid", form(srt))).status).toBe(404);
    const other = await makeUser("other");
    session.user = { id: other.id, email: other.email, name: null };
    expect((await post(video.id, form(srt))).status).toBe(404);
  });
});
