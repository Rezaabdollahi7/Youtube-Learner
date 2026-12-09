import { describe, expect, it } from "vitest";
import { parseYouTubeUrl } from "./url";

const ID = "dQw4w9WgXcQ";

describe("parseYouTubeUrl", () => {
  it.each([
    `https://www.youtube.com/watch?v=${ID}`,
    `https://youtube.com/watch?v=${ID}&t=42s&list=PL123`,
    `https://m.youtube.com/watch?v=${ID}`,
    `youtube.com/watch?v=${ID}`,
    `https://youtu.be/${ID}`,
    `https://youtu.be/${ID}?si=abc&t=10`,
    `https://www.youtube.com/shorts/${ID}`,
    `https://youtube.com/shorts/${ID}?feature=share`,
    `https://www.youtube.com/embed/${ID}`,
    `https://www.youtube.com/live/${ID}`,
    `  https://youtu.be/${ID}  `,
  ])("accepts %s", (url) => {
    expect(parseYouTubeUrl(url)).toEqual({ ok: true, videoId: ID });
  });

  it.each([
    ["", "EMPTY"],
    ["not a url at all", "NOT_URL"],
    ["https://vimeo.com/123456", "NOT_YOUTUBE"],
    ["https://evil.com/watch?v=dQw4w9WgXcQ", "NOT_YOUTUBE"],
    ["https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ", "NOT_YOUTUBE"],
    ["https://www.youtube.com/watch?v=short", "NO_VIDEO_ID"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ<script>", "NO_VIDEO_ID"],
    ["https://www.youtube.com/channel/UC123", "NO_VIDEO_ID"],
    ["https://youtu.be/", "NO_VIDEO_ID"],
    ["javascript:alert(1)", "NOT_URL"],
  ])("rejects %s (%s)", (url, reason) => {
    expect(parseYouTubeUrl(url)).toEqual({ ok: false, reason });
  });
});
