import { describe, expect, it } from "vitest";
import transcriptFixture from "@/lib/transcript/providers/fixtures/supadata/transcript-en.json";
import { AiError } from "@/lib/ai/errors";
import { normalizeTranscript } from "@/lib/transcript/normalize";
import { fakeAi } from "../../../tests/fakes/ai";
import { analyzeTranscript, CHUNK_CHARS } from "./engine";

const normalized = normalizeTranscript({
  language: "en",
  source: "test",
  cues: transcriptFixture.content.map((c) => ({ startMs: c.offset, endMs: c.offset + c.duration, text: c.text })),
});
const input = { title: "Three habits", channel: "Chan", segments: normalized.segments, durationMs: normalized.durationMs };
const starts = new Set(normalized.segments.map((s) => s.startMs));

describe("analyzeTranscript", () => {
  it("runs three calls for a short transcript and verifies every timestamp against it", async () => {
    const ai = fakeAi();
    const progress: number[] = [];
    const r = await analyzeTranscript(ai, input, { onProgress: (f) => void progress.push(f) });

    expect(ai.calls.sort()).toEqual(["video_document", "video_timeline", "video_vocabulary"]);
    expect(progress.at(-1)).toBe(1);
    expect(r).toMatchObject({ model: "fake-model", promptVersion: "analysis-v1" });

    // Chapters: first at 0, contiguous, last ends at the video end, invented 88:00 dropped, duplicate merged.
    expect(r.chapters[0]!.startMs).toBe(0);
    expect(r.chapters.at(-1)!.endMs).toBe(input.durationMs);
    r.chapters.forEach((c, i) => i > 0 && expect(c.startMs).toBe(r.chapters[i - 1]!.endMs));
    expect(r.chapters.map((c) => c.titleEn)).not.toContain("Invented");
    expect(r.chapters.map((c) => c.titleEn)).not.toContain("Duplicate");
    for (const c of r.chapters.slice(1)) expect(starts.has(c.startMs)).toBe(true);

    // Vocabulary: invented "serendipity" and the case-duplicate are gone; times come from the transcript.
    expect(r.vocabulary.map((v) => v.term)).toEqual(["rule of thumb", "cramming", "Spaced Repetition", "get to the bottom of"]);
    for (const v of r.vocabulary) expect(starts.has(v.occurrenceMs)).toBe(true);

    // Summary: the out-of-range 99:59 timestamp is removed, the idea itself kept.
    expect(r.summary.mainIdeas[1]).toEqual({ textFa: "زمان نامعتبر" });
    expect(starts.has(r.summary.mainIdeas[0]!.startMs!)).toBe(true);
  });

  it("maps notes per chunk and reduces for long transcripts", async () => {
    const long = Array.from({ length: 400 }, (_, i) => ({
      startMs: i * 10_000,
      endMs: i * 10_000 + 9_000,
      text: `Sentence number ${i} explains the rule of thumb about cramming in some detail for learners.`,
    }));
    expect(long.map((s) => s.text).join("\n").length).toBeGreaterThan(CHUNK_CHARS);
    const ai = fakeAi();
    const r = await analyzeTranscript(ai, { ...input, segments: long, durationMs: 4_000_000 });
    const notes = ai.calls.filter((c) => c === "transcript_notes").length;
    expect(notes).toBeGreaterThan(1);
    expect(ai.calls.filter((c) => c === "video_vocabulary").length).toBe(notes);
    expect(r.vocabulary.map((v) => v.term)).toEqual(["rule of thumb", "cramming"]);
    expect(r.chapters[0]!.startMs).toBe(0);
  });

  it("propagates AI errors unchanged for the pipeline to classify", async () => {
    const ai = fakeAi({ video_timeline: new AiError("RATE_LIMITED", "slow down") });
    await expect(analyzeTranscript(ai, input)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
