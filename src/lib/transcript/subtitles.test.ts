import { describe, expect, it } from "vitest";
import { AppError } from "@/lib/errors";
import { detectFormat, parseSubtitles } from "./subtitles";

const SRT = `1
00:00:01,000 --> 00:00:04,200
Hello and welcome to this lesson.

2
00:00:04,500 --> 00:00:08,000
Today we talk about <i>closures</i>.

3
00:01:02,000 --> 00:01:05,500
A closure remembers its scope.
`;

const VTT = `WEBVTT - Lesson

NOTE this is a comment

intro
00:01.000 --> 00:04.200 align:start position:10%
Hello and welcome.

00:04.500 --> 00:08.000
<v Speaker>Today we talk about closures.</v>

01:01:02.000 --> 01:01:05.500
Hours are optional in VTT.
`;

function issuesOf(fn: () => unknown): string[] {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(AppError);
    expect((e as AppError).code).toBe("INVALID_SUBTITLE_FILE");
    return (e as AppError).issues ?? [];
  }
  throw new Error("expected INVALID_SUBTITLE_FILE");
}

describe("parseSubtitles — SRT", () => {
  it("parses cues with millisecond timestamps", () => {
    const { format, cues } = parseSubtitles("lesson.srt", SRT);
    expect(format).toBe("srt");
    expect(cues).toEqual([
      { startMs: 1_000, endMs: 4_200, text: "Hello and welcome to this lesson." },
      { startMs: 4_500, endMs: 8_000, text: "Today we talk about <i>closures</i>." },
      { startMs: 62_000, endMs: 65_500, text: "A closure remembers its scope." },
    ]);
  });

  it("accepts CRLF, a BOM, multi-line cues, missing numbers and '.' separators", () => {
    const messy = "﻿1\r\n00:00:01.000 --> 00:00:02,000\r\nline one\r\nline two\r\n\r\n00:00:03,000 --> 00:00:04,000\r\nno number\r\n\r\n3\r\n00:00:05,000 --> 00:00:06,000\r\nthird\r\n";
    const { cues } = parseSubtitles("x.srt", messy);
    expect(cues.map((c) => c.text)).toEqual(["line one\nline two", "no number", "third"]);
  });

  it.each([
    ["end before start", "1\n00:00:05,000 --> 00:00:01,000\nx\n", "زمان پایان"],
    ["bad minutes", "1\n00:75:00,000 --> 00:76:00,000\nx\n", "۵۹"],
    ["garbage timing", "1\n00:00:01 to 00:00:02\nx\n", "زمان‌بندی"],
    ["broken arrow line", "1\n00:00:01,000 --> soon\nx\n", "قالب زمان"],
  ])("rejects %s with a line-numbered issue", (_name, body, needle) => {
    const issues = issuesOf(() => parseSubtitles("x.srt", `${body}\n${SRT}`));
    expect(issues[0]).toContain("خط ۲");
    expect(issues.join(" ")).toContain(needle);
  });

  it("rejects empty, binary, tiny and non-subtitle files", () => {
    expect(issuesOf(() => parseSubtitles("x.srt", "   \n"))).toEqual(["فایل خالی است."]);
    expect(issuesOf(() => parseSubtitles("x.srt", "abc\u0000def"))[0]).toContain("باینری");
    expect(issuesOf(() => parseSubtitles("x.srt", "1\n00:00:01,000 --> 00:00:02,000\nonly one\n"))[0]).toContain("پیدا نشد");
    expect(issuesOf(() => parseSubtitles("notes.txt", "just some text"))[0]).toContain("SRT یا VTT");
  });

  it("rejects shuffled files", () => {
    const shuffled = Array.from({ length: 20 }, (_, k) => {
      const t = (k % 2 ? 100 - k : k) * 1000;
      const f = (ms: number) =>
        `00:${String(Math.floor(ms / 60000)).padStart(2, "0")}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")},${String(ms % 1000).padStart(3, "0")}`;
      return `${k + 1}\n${f(t)} --> ${f(t + 900)}\nline ${k}\n`;
    }).join("\n");
    expect(issuesOf(() => parseSubtitles("x.srt", shuffled))[0]).toContain("ترتیب");
  });

  it("caps the number of reported issues", () => {
    const bad = Array.from({ length: 30 }, (_, k) => `${k + 1}\n00:00:0${k % 9},000 --> nope\nx\n`).join("\n");
    const issues = issuesOf(() => parseSubtitles("x.srt", bad));
    expect(issues).toHaveLength(9);
    expect(issues.at(-1)).toContain("مورد دیگر");
  });
});

describe("parseSubtitles — VTT", () => {
  it("parses headers, notes, identifiers, settings and optional hours", () => {
    const { format, cues } = parseSubtitles("lesson.vtt", VTT);
    expect(format).toBe("vtt");
    expect(cues).toHaveLength(3);
    expect(cues[0]).toEqual({ startMs: 1_000, endMs: 4_200, text: "Hello and welcome." });
    expect(cues[2]!.startMs).toBe(3_662_000);
  });

  it("requires the WEBVTT header for .vtt files", () => {
    expect(issuesOf(() => parseSubtitles("x.vtt", "00:01.000 --> 00:02.000\nhi\n"))[0]).toContain("WEBVTT");
  });

  it("detects VTT content even with a wrong extension", () => {
    expect(detectFormat("subs.srt", VTT)).toBe("vtt");
    expect(detectFormat("subs.SRT", SRT)).toBe("srt");
    expect(detectFormat("subs.txt", SRT)).toBeNull();
  });
});
