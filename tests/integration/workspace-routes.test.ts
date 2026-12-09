import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeAi } from "../fakes/ai";
import { db, makeUser, resetDb } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | { id: string; email: string; name: null } }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => session.user }));
vi.mock("@/lib/ai", () => ({ getAiProvider: () => fakeAi({}, { chunks: ["پاسخ ", "[0:12]"] }) }));

const notes = await import("@/app/api/videos/[id]/notes/route");
const note = await import("@/app/api/videos/[id]/notes/[noteId]/route");
const chat = await import("@/app/api/videos/[id]/chat/route");

beforeEach(async () => {
  await resetDb();
  session.user = null;
});

async function seed() {
  const user = await makeUser();
  const video = await db.video.create({
    data: {
      youtubeId: "wsRoute0001",
      title: "t",
      durationSec: 30,
      analysis: { create: { status: "COMPLETED" } },
      users: { create: { userId: user.id } },
      segments: { create: [{ index: 0, startMs: 0, endMs: 30_000, text: "Hello there." }] },
    },
  });
  session.user = { id: user.id, email: user.email, name: null };
  return video;
}

const params = <T,>(p: T) => ({ params: Promise.resolve(p) });
const json = (url: string, method: string, body?: unknown) =>
  new Request(`http://localhost${url}`, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

describe("notes routes", () => {
  it("CRUD with validation", async () => {
    const v = await seed();
    const base = `/api/videos/${v.id}/notes`;
    expect((await notes.POST(json(base, "POST", { content: "  " }), params({ id: v.id }))).status).toBe(400);
    expect((await notes.POST(json(base, "POST", { content: "x", timestampMs: -1 }), params({ id: v.id }))).status).toBe(400);
    const created = await notes.POST(json(base, "POST", { content: "یادداشت", timestampMs: 12_000 }), params({ id: v.id }));
    expect(created.status).toBe(201);
    const { note: n } = (await created.json()) as { note: { id: string } };
    const patched = await note.PATCH(json(`${base}/${n.id}`, "PATCH", { content: "ویرایش" }), params({ id: v.id, noteId: n.id }));
    expect(((await patched.json()) as { note: { content: string } }).note.content).toBe("ویرایش");
    const list = (await (await notes.GET(json(base, "GET"), params({ id: v.id }))).json()) as { notes: unknown[] };
    expect(list.notes).toHaveLength(1);
    expect((await note.DELETE(json(`${base}/${n.id}`, "DELETE"), params({ id: v.id, noteId: n.id }))).status).toBe(204);
    expect((await note.DELETE(json(`${base}/${n.id}`, "DELETE"), params({ id: v.id, noteId: n.id }))).status).toBe(404);
  });

  it("401 without a session, 404 for malformed ids", async () => {
    const v = await seed();
    expect((await notes.GET(json("/x", "GET"), params({ id: "nope" }))).status).toBe(404);
    session.user = null;
    expect((await notes.GET(json("/x", "GET"), params({ id: v.id }))).status).toBe(401);
  });
});

describe("chat route", () => {
  it("streams NDJSON events and validates the body", async () => {
    const v = await seed();
    const url = `/api/videos/${v.id}/chat`;
    expect((await chat.POST(json(url, "POST", { message: "" }), params({ id: v.id }))).status).toBe(400);

    const res = await chat.POST(json(url, "POST", { message: "چه گفت؟", currentMs: 5_000 }), params({ id: v.id }));
    expect(res.headers.get("content-type")).toContain("application/x-ndjson");
    const events = (await res.text())
      .trim()
      .split("\n")
      .map((l) => JSON.parse(l) as { type: string; message?: { content: string; citations: unknown[] } });
    expect(events.map((e) => e.type)).toEqual(["start", "delta", "delta", "done"]);
    expect(events.at(-1)!.message).toMatchObject({ content: "پاسخ [0:00]", citations: [{ startMs: 0, quote: "Hello there." }] });

    const history = (await (await chat.GET(json(url, "GET"), params({ id: v.id }))).json()) as { messages: unknown[] };
    expect(history.messages).toHaveLength(2);
    expect((await chat.DELETE(json(url, "DELETE"), params({ id: v.id }))).status).toBe(204);
    expect(((await (await chat.GET(json(url, "GET"), params({ id: v.id }))).json()) as { messages: unknown[] }).messages).toHaveLength(0);
  });

  it("returns a JSON 409 before streaming when the analysis is not ready", async () => {
    const v = await seed();
    await db.videoAnalysis.update({ where: { videoId: v.id }, data: { status: "ANALYZING" } });
    const res = await chat.POST(json(`/api/videos/${v.id}/chat`, "POST", { message: "?" }), params({ id: v.id }));
    expect(res.status).toBe(409);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("ANALYSIS_NOT_READY");
  });
});
