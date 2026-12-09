import { describe, expect, it } from "vitest";
import { cleanCueText, looksEnglish, normalizeTranscript } from "./normalize";

describe("cleanCueText", () => {
  it.each([
    ["Today we talk about <i>closures</i>.", "Today we talk about closures."],
    ["it&#39;s &amp; that&#x27;s", "it's & that's"],
    ["[Music]", ""],
    ["♪ ♪", ""],
    [">> So, welcome back", "So, welcome back"],
    ["(applause) thanks", "thanks"],
    ["<v Speaker>Hello</v>", "Hello"],
    ["  many\n  spaces  ", "many spaces"],
  ])("%j → %j", (input, out) => expect(cleanCueText(input)).toBe(out));
});

describe("normalizeTranscript", () => {
  const raw = (cues: [number, number, string][]) => ({
    language: "en",
    source: "test",
    cues: cues.map(([startMs, endMs, text]) => ({ startMs, endMs, text })),
  });

  it("merges short cues into segments and splits at sentence ends", () => {
    const n = normalizeTranscript(
      raw([
        [0, 1_500, "Hello everyone,"],
        [1_500, 3_000, "welcome to the course."],
        [3_000, 4_500, "Today we learn"],
        [4_500, 6_000, "about closures."],
        [6_000, 8_000, "Let's start."],
      ]),
    );
    expect(n.segments.map((s) => s.text)).toEqual([
      "Hello everyone, welcome to the course. Today we learn about closures.",
      "Let's start.",
    ]);
    expect(n.segments[0]).toMatchObject({ index: 0, startMs: 0, endMs: 6_000 });
    expect(n.durationMs).toBe(8_000);
  });

  it("drops rolling-caption overlap and exact repeats", () => {
    const n = normalizeTranscript(
      raw([
        [0, 2_000, "so today we are"],
        [2_000, 4_000, "today we are going to talk"],
        [4_000, 6_000, "today we are going to talk"],
        [6_000, 8_000, "going to talk about memory"],
      ]),
    );
    expect(n.segments[0]!.text).toBe("so today we are going to talk about memory");
  });

  it("breaks on long gaps, removes sound tags, sorts and never overlaps", () => {
    const n = normalizeTranscript(
      raw([
        [20_000, 22_000, "After the break."],
        [0, 2_000, "Before"],
        [1_000, 3_000, "[Music]"],
        [2_500, 30_000, "a cue that runs long"],
      ]),
    );
    for (let i = 1; i < n.segments.length; i++) {
      expect(n.segments[i - 1]!.endMs).toBeLessThanOrEqual(n.segments[i]!.startMs);
      expect(n.segments[i]!.index).toBe(i);
    }
    expect(n.segments.map((s) => s.text).join(" ")).not.toContain("Music");
  });

  it("produces identical structure for equivalent cues from any source", () => {
    const cues: [number, number, string][] = [
      [0, 2_000, "One."],
      [5_000, 7_000, "Two."],
    ];
    const a = normalizeTranscript({ ...raw(cues), source: "supadata" });
    const b = normalizeTranscript({ ...raw(cues), source: "upload:srt" });
    expect(a.segments).toEqual(b.segments);
  });
});

describe("looksEnglish", () => {
  it("accepts English and rejects other scripts", () => {
    expect(looksEnglish([{ text: "The dependency array tells React when to re-run the effect." }])).toBe(true);
    expect(looksEnglish([{ text: "این یک متن فارسی است که نباید انگلیسی تشخیص داده شود." }])).toBe(false);
    expect(looksEnglish([{ text: "ok" }])).toBe(false);
  });
});
