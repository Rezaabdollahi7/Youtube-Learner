import { describe, expect, it, vi } from "vitest";
import { DataApiMetadataProvider, OEmbedMetadataProvider, parseIsoDuration } from "./metadata";

const ID = "dQw4w9WgXcQ";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("OEmbedMetadataProvider", () => {
  it("maps a public video", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(
      json({ title: " Never Gonna ", author_name: "Rick", thumbnail_url: "https://i.ytimg.com/vi/x/hq.jpg" }),
    );
    const m = await new OEmbedMetadataProvider(f).get(ID);
    expect(m).toMatchObject({ youtubeId: ID, title: "Never Gonna", channelTitle: "Rick", durationSec: null });
    expect(String(f.mock.calls[0]![0])).toContain(encodeURIComponent(`https://www.youtube.com/watch?v=${ID}`));
  });

  it.each([
    [401, "VIDEO_PRIVATE"],
    [403, "VIDEO_PRIVATE"],
    [404, "VIDEO_NOT_FOUND"],
    [400, "VIDEO_NOT_FOUND"],
  ])("HTTP %i → %s", async (status, code) => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(new Response("x", { status }));
    await expect(new OEmbedMetadataProvider(f).get(ID)).rejects.toMatchObject({ code, transient: false });
  });

  it("treats 5xx and network errors as transient", async () => {
    const f5 = vi.fn<typeof fetch>().mockResolvedValue(new Response("x", { status: 503 }));
    await expect(new OEmbedMetadataProvider(f5).get(ID)).rejects.toMatchObject({ code: "METADATA_UNAVAILABLE", transient: true });
    const fn = vi.fn<typeof fetch>().mockRejectedValue(new TypeError("fetch failed"));
    await expect(new OEmbedMetadataProvider(fn).get(ID)).rejects.toMatchObject({ code: "METADATA_UNAVAILABLE", transient: true });
  });

  it("never requests an unvalidated id", async () => {
    const f = vi.fn<typeof fetch>();
    await expect(new OEmbedMetadataProvider(f).get("../../etc")).rejects.toMatchObject({ code: "INVALID_URL" });
    expect(f).not.toHaveBeenCalled();
  });
});

describe("DataApiMetadataProvider", () => {
  const item = (over: Record<string, unknown> = {}) => ({
    snippet: { title: "T", channelTitle: "C", liveBroadcastContent: "none", thumbnails: { high: { url: "h" } } },
    contentDetails: { duration: "PT12M34S" },
    status: { privacyStatus: "public", embeddable: true },
    ...over,
  });

  it("maps duration and sends the key in a header", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(json({ items: [item()] }));
    const m = await new DataApiMetadataProvider("key", f).get(ID);
    expect(m).toMatchObject({ durationSec: 754, thumbnailUrl: "h", isLive: false, source: "data-api" });
    expect(String(f.mock.calls[0]![0])).not.toContain("key=");
    expect((f.mock.calls[0]![1]!.headers as Record<string, string>)["x-goog-api-key"]).toBe("key");
  });

  it("detects missing, private and live videos", async () => {
    await expect(
      new DataApiMetadataProvider("k", vi.fn<typeof fetch>().mockResolvedValue(json({ items: [] }))).get(ID),
    ).rejects.toMatchObject({ code: "VIDEO_NOT_FOUND" });
    await expect(
      new DataApiMetadataProvider("k", vi.fn<typeof fetch>().mockResolvedValue(json({ items: [item({ status: { privacyStatus: "private" } })] }))).get(ID),
    ).rejects.toMatchObject({ code: "VIDEO_PRIVATE" });
    const live = await new DataApiMetadataProvider(
      "k",
      vi.fn<typeof fetch>().mockResolvedValue(json({ items: [item({ snippet: { title: "L", liveBroadcastContent: "live" } })] })),
    ).get(ID);
    expect(live.isLive).toBe(true);
  });
});

describe("parseIsoDuration", () => {
  it("parses", () => {
    expect(parseIsoDuration("PT1H2M3S")).toBe(3723);
    expect(parseIsoDuration("PT45S")).toBe(45);
    expect(parseIsoDuration("P1DT1M")).toBe(86_460);
    expect(parseIsoDuration("nonsense")).toBeNull();
  });
});
