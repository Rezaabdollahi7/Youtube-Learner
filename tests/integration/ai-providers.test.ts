import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { resetEnvCache } from "@/config/env";
import { AiError } from "@/lib/ai/errors";
import { FallbackProvider } from "@/lib/ai/fallback";
import { runAnalysis } from "@/services/analysis/pipeline";
import { fakeAi } from "../fakes/ai";
import { startFakeOpenAI } from "../fakes/openai-server";
import { db, fakeMetadata, makeUser, resetDb } from "./helpers";

const session = vi.hoisted(() => ({ user: null as null | { id: string; email: string; name: null } }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => session.user }));

const list = await import("@/app/api/ai-providers/route");
const one = await import("@/app/api/ai-providers/[id]/route");
const test = await import("@/app/api/ai-providers/[id]/test/route");
const order = await import("@/app/api/ai-providers/order/route");
const repo = await import("@/services/ai-providers/repository");
const { getAiProvider } = await import("@/lib/ai");

const SECRET_KEY = "sk-live-very-secret-123456";
const params = <T,>(p: T) => ({ params: Promise.resolve(p) });
const req = (method: string, body?: unknown) =>
  new Request("http://localhost/api/ai-providers", { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });

let server: Awaited<ReturnType<typeof startFakeOpenAI>>;
beforeAll(async () => {
  server = await startFakeOpenAI({
    models: ["test-model"],
    answer: () => "The sky looks blue because air molecules scatter short blue wavelengths of sunlight more than red ones.",
    // Like some real gateways: a rejected key is echoed back in the error message.
    fail: (auth) => (auth.endsWith("wrong-key-0000") ? { status: 401, body: JSON.stringify({ error: { message: `Invalid API key: wrong-key-0000` } }) } : null),
  });
});
afterAll(() => server.close());

beforeEach(async () => {
  await resetDb();
  vi.stubEnv("AUTH_SECRET", "integration-test-auth-secret-0123456789");
  vi.stubEnv("AI_API_KEY", "");
  resetEnvCache();
  const owner = await makeUser("owner");
  session.user = { id: owner.id, email: owner.email, name: null };
});
afterEach(() => {
  vi.unstubAllEnvs();
  resetEnvCache();
});

const create = async (over: Record<string, unknown> = {}) => {
  const res = await list.POST(req("POST", { name: "Local", baseUrl: server.baseUrl, model: "test-model", apiKey: SECRET_KEY, ...over }));
  expect(res.status).toBe(201);
  return ((await res.json()) as { provider: { id: string } }).provider;
};

describe("AI provider manager: storage and access", () => {
  it("encrypts stored keys and never returns them", async () => {
    const p = await create();
    const row = await db.aiProvider.findUniqueOrThrow({ where: { id: p.id } });
    expect(row.apiKeyEncrypted).toMatch(/^v1:/);
    expect(row.apiKeyEncrypted).not.toContain(SECRET_KEY);

    const body = await (await list.GET(req("GET"))).text();
    expect(body).not.toContain(SECRET_KEY);
    expect(body).not.toContain(row.apiKeyEncrypted!);
    expect(JSON.parse(body).providers[0]).toMatchObject({ name: "Local", keySource: "stored", keyStatus: "ok", apiKeyEnv: null });
  });

  it("is owner-only", async () => {
    await create();
    const other = await makeUser("guest");
    session.user = { id: other.id, email: other.email, name: null };
    expect((await list.GET(req("GET"))).status).toBe(403);
    expect((await list.POST(req("POST", { name: "x", baseUrl: server.baseUrl, model: "m", apiKey: "k" }))).status).toBe(403);
    session.user = null;
    expect((await list.GET(req("GET"))).status).toBe(401);
  });

  it("validates input: http(s) only, no credentials in the URL, allowed variable names, unique names", async () => {
    const bad = async (body: Record<string, unknown>) => (await list.POST(req("POST", { name: "n", model: "m", apiKey: "k", baseUrl: server.baseUrl, ...body }))).status;
    expect(await bad({ baseUrl: "ftp://x.test/v1" })).toBe(400);
    expect(await bad({ baseUrl: "https://user:pass@x.test/v1" })).toBe(400);
    expect(await bad({ apiKey: undefined, apiKeyEnv: "DATABASE_URL" })).toBe(400);
    expect(await bad({ apiKey: undefined, apiKeyEnv: "SUPADATA_API_KEY" })).toBe(400);
    expect(await bad({ apiKey: undefined })).toBe(400); // no key at all
    await create({ name: "Dup" });
    expect(await bad({ name: "Dup" })).toBe(400);
    // A pasted full endpoint is trimmed to the base URL.
    const p = await create({ name: "Trim", baseUrl: `${server.baseUrl}/chat/completions/` });
    expect((await db.aiProvider.findUniqueOrThrow({ where: { id: p.id } })).baseUrl).toBe(server.baseUrl);
  });

  it("requires the key again when the address changes, so a key is never sent to a new host", async () => {
    const p = await create();
    const moved = await one.PATCH(req("PATCH", { baseUrl: "https://elsewhere.test/v1" }), params({ id: p.id }));
    expect(moved.status).toBe(400);
    const ok = await one.PATCH(req("PATCH", { baseUrl: "https://elsewhere.test/v1", apiKey: "new-key-123456" }), params({ id: p.id }));
    expect(ok.status).toBe(200);
    // Other edits keep the stored key.
    await one.PATCH(req("PATCH", { model: "other", timeoutMs: 30_000 }), params({ id: p.id }));
    const row = await db.aiProvider.findUniqueOrThrow({ where: { id: p.id } });
    expect(row.apiKeyEncrypted).toBeTruthy();
    expect(row.model).toBe("other");
  });

  it("orders providers: the first enabled one is the default, disabled ones are left out", async () => {
    vi.stubEnv("B_API_KEY", "b-key-123456");
    const a = await create({ name: "A" });
    const b = await create({ name: "B", apiKey: undefined, apiKeyEnv: "B_API_KEY" });
    const c = await create({ name: "C", enabled: false });
    expect((await order.POST(req("POST", { ids: [b.id, a.id, c.id] }))).status).toBe(200);
    const chain = await getAiProvider();
    expect(chain).toBeInstanceOf(FallbackProvider);
    expect(chain.model).toBe("B/test-model");
    const data = (await (await list.GET(req("GET"))).json()) as { chain: { source: string; order: string[] } };
    expect(data.chain).toMatchObject({ source: "manager", order: [b.id, a.id] });
  });

  it("uses the .env provider only while no managed provider is usable", async () => {
    vi.stubEnv("AI_API_KEY", "fm-key-123456");
    resetEnvCache();
    expect((await getAiProvider()).model).toMatch(/^\.env \(AI_BASE_URL\)\//);
    const p = await create();
    expect((await getAiProvider()).model).toBe("Local/test-model");
    await one.DELETE(req("DELETE"), params({ id: p.id }));
    expect((await getAiProvider()).model).toMatch(/^\.env/);
  });
});

describe("AI provider manager: tests", () => {
  it("runs a test case against the real HTTP path and logs it", async () => {
    const p = await create();
    const res = await test.POST(req("POST", { caseId: "simple_en" }), params({ id: p.id }));
    const { result } = (await res.json()) as { result: { ok: boolean; servedModel: string; checks: { id: string; ok: boolean }[] } };
    expect(result.ok).toBe(true);
    expect(result.servedModel).toBe("test-model");
    expect(server.requests.at(-1)?.auth).toBe(`Bearer ${SECRET_KEY}`);
    const logs = await db.aiCallLog.findMany({ where: { providerId: p.id } });
    expect(logs).toMatchObject([{ source: "test", operation: "simple_en", ok: true }]);
  });

  it("reports failures with the key scrubbed from provider error messages", async () => {
    const p = await create({ apiKey: "wrong-key-0000" });
    const res = await test.POST(req("POST", { caseId: "connectivity" }), params({ id: p.id }));
    const text = await res.text();
    expect(text).not.toContain("wrong-key-0000");
    const { result } = JSON.parse(text) as { result: { ok: boolean; error: { code: string; message: string } } };
    expect(result.ok).toBe(false);
    expect(result.error.code).toBe("AUTH");
    expect(result.error.message).toContain("[redacted]");
    const log = await db.aiCallLog.findFirstOrThrow({ where: { providerId: p.id } });
    expect(log.errorMessage).not.toContain("wrong-key-0000");
  });

  it("rejects unknown cases", async () => {
    const p = await create();
    expect((await test.POST(req("POST", { caseId: "nope" }), params({ id: p.id }))).status).toBe(400);
  });
});

describe("fallback inside a long analysis", () => {
  it("completes when the primary fails part-way, without repeating calls that already succeeded", async () => {
    const user = await makeUser();
    const video = await db.video.create({
      data: {
        youtubeId: "fallback001",
        title: "t",
        durationSec: 30,
        transcriptSource: "upload:srt",
        analysis: { create: { status: "PENDING" } },
        users: { create: { userId: user.id } },
        segments: {
          create: Array.from({ length: 12 }, (_, i) => ({ index: i, startMs: i * 5_000, endMs: (i + 1) * 5_000, text: `Sentence number ${i} about learning habits and spaced practice.` })),
        },
      },
    });
    const primary = fakeAi({ video_timeline: new AiError("RATE_LIMITED", "quota") });
    const backup = fakeAi();
    const chain = () => new FallbackProvider([
      { key: "p", name: "Primary", provider: primary },
      { key: "b", name: "Backup", provider: backup },
    ]);
    await runAnalysis(video.id, { attempt: 1, maxAttempts: 3 }, {
      db,
      metadata: fakeMetadata({ durationSec: 60 }),
      transcript: { id: "none", fetch: async () => { throw new Error("not used"); } },
      ai: chain,
      maxDurationSec: 3_600,
    });
    const analysis = await db.videoAnalysis.findUniqueOrThrow({ where: { videoId: video.id } });
    expect(analysis.status).toBe("COMPLETED");
    expect(primary.calls).toEqual(expect.arrayContaining(["video_document", "video_timeline"]));
    expect(backup.calls).toEqual(["video_timeline"]); // only the call that failed moved over
    expect(analysis.model).toContain("Primary/fake-model");
    expect(analysis.model).toContain("Backup/fake-model");
  });
});
