import { describe, expect, it } from "vitest";
import { buildChapters, findOccurrence, snapToSegment, verifyVocabulary } from "./postprocess";
import { chunkSegments, parseClock, segmentAt } from "./timecode";

const segs = [
  { startMs: 0, endMs: 9_000, text: "Hi everyone, welcome back." },
  { startMs: 9_000, endMs: 30_000, text: "Today we talk about the rule of" },
  { startMs: 30_000, endMs: 61_000, text: "thumb for spaced repetition." },
  { startMs: 61_000, endMs: 95_000, text: "Cramming does not work. Spaced repetition does." },
  { startMs: 95_000, endMs: 130_000, text: "Thanks for watching!" },
];
const DURATION = 130_000;

describe("timecodes", () => {
  it("parses mm:ss and h:mm:ss, rejecting malformed values", () => {
    expect(parseClock("0:09")).toBe(9_000);
    expect(parseClock("12:34")).toBe(754_000);
    expect(parseClock("1:02:03")).toBe(3_723_000);
    expect(parseClock("1:75")).toBeNull();
    expect(parseClock("1:60:00")).toBeNull();
    expect(parseClock("754")).toBeNull();
  });

  it("finds the segment containing a time", () => {
    expect(segmentAt(segs, 0)).toBe(0);
    expect(segmentAt(segs, 45_000)).toBe(2);
    expect(segmentAt(segs, 999_999)).toBe(4);
  });

  it("chunks on segment boundaries without losing segments", () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ startMs: i * 1000, text: "x".repeat(90) }));
    const chunks = chunkSegments(many, 1_000);
    expect(chunks.flat()).toHaveLength(50);
    for (const c of chunks) expect(c.map((s) => `[0:00] ${s.text}`).join("\n").length).toBeLessThanOrEqual(1_000);
  });

  it("snaps to the containing segment start and rejects times past the end", () => {
    expect(snapToSegment(segs, "0:45", DURATION)).toBe(30_000);
    expect(snapToSegment(segs, "5:00", DURATION)).toBeNull();
    expect(snapToSegment(segs, "garbage", DURATION)).toBeNull();
    expect(snapToSegment(segs, undefined, DURATION)).toBeNull();
  });
});

describe("buildChapters", () => {
  const ch = (start: string, titleEn = start) => ({ start, titleEn, titleFa: "ف", explanationFa: "ت", keyPoints: ["ن"] });

  it("produces ordered, contiguous chapters covering the whole video", () => {
    const out = buildChapters({ chapters: [ch("1:05", "b"), ch("0:10", "a"), ch("9:99"), ch("44:00")] }, segs, DURATION);
    expect(out.map((c) => [c.titleEn, c.startMs, c.endMs])).toEqual([
      ["a", 0, 61_000],
      ["b", 61_000, DURATION],
    ]);
  });

  it("merges chapters closer than 20 s and drops a stub at the end", () => {
    const withOutro = [...segs.slice(0, 4), { startMs: 95_000, endMs: 120_000, text: "Thanks." }, { startMs: 120_000, endMs: 130_000, text: "Bye." }];
    const out = buildChapters({ chapters: [ch("0:00", "a"), ch("0:10", "too-close"), ch("1:05", "b"), ch("2:05", "stub")] }, withOutro, DURATION);
    expect(out.map((c) => c.titleEn)).toEqual(["a", "b"]);
    expect(out.at(-1)!.endMs).toBe(DURATION);
  });
});

describe("vocabulary verification", () => {
  const item = (term: string, start = "0:00") => ({
    term,
    category: "IDIOM" as const,
    meaningFa: "م",
    definitionEn: "d",
    exampleEn: "e",
    contextFa: "ک",
    difficulty: "INTERMEDIATE" as const,
    start,
  });

  it("finds whole-word occurrences, including phrases split across segments", () => {
    expect(findOccurrence(segs, "rule of thumb")).toBe(9_000);
    expect(findOccurrence(segs, "cramming")).toBe(61_000);
    expect(findOccurrence(segs, "cram")).toBeNull();
  });

  it("uses the model's timestamp to choose between occurrences", () => {
    expect(findOccurrence(segs, "spaced repetition", 70_000)).toBe(61_000);
    expect(findOccurrence(segs, "spaced repetition", 0)).toBe(30_000);
  });

  it("drops invented and duplicate terms and takes times from the transcript", () => {
    const out = verifyVocabulary(
      { items: [item("Cramming", "0:01"), item("cramming"), item("serendipity"), item("spaced repetition", "1:10")] },
      segs,
      DURATION,
    );
    expect(out.map((v) => [v.term, v.occurrenceMs])).toEqual([
      ["Cramming", 61_000],
      ["spaced repetition", 61_000],
    ]);
  });
});
