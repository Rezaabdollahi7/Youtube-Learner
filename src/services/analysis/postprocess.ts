import type { Chapter, Summary, Takeaway, VocabularyItemData } from "@/lib/validation/analysis";
import type { TranscriptSegment } from "@/lib/transcript/types";
import type { DocumentAi, TimelineAi, VocabularyAi } from "./ai-schemas";
import { parseClock, segmentAt } from "./timecode";

type Seg = Pick<TranscriptSegment, "startMs" | "endMs" | "text">;

/** Snap a model timestamp to the start of the segment that contains it; null if invalid or past the end. */
export function snapToSegment(segments: Seg[], clock: string | undefined, durationMs: number): number | null {
  if (!clock || segments.length === 0) return null;
  const ms = parseClock(clock);
  if (ms === null || ms > durationMs) return null;
  return segments[segmentAt(segments, ms)]!.startMs;
}

const MIN_CHAPTER_MS = 20_000;

/**
 * Chapters from the model → contiguous, ordered chapters covering the whole video.
 * Invalid timestamps are dropped, duplicates and chapters shorter than 20 s are merged
 * into their predecessor, the first chapter starts at 0 and the last ends at the video's end.
 */
export function buildChapters(ai: TimelineAi, segments: Seg[], durationMs: number): Chapter[] {
  const snapped = ai.chapters
    .map((c) => ({ ...c, startMs: snapToSegment(segments, c.start, durationMs) }))
    .filter((c): c is typeof c & { startMs: number } => c.startMs !== null)
    .sort((a, b) => a.startMs - b.startMs);

  const kept: typeof snapped = [];
  for (const c of snapped) {
    const prev = kept.at(-1);
    if (prev && c.startMs - prev.startMs < MIN_CHAPTER_MS) continue;
    kept.push(c);
  }
  if (kept.length === 0) return [];
  kept[0] = { ...kept[0]!, startMs: 0 };
  // A last chapter that starts in the final 20 s would be a stub: fold it into the previous one.
  if (kept.length > 1 && durationMs - kept.at(-1)!.startMs < MIN_CHAPTER_MS) kept.pop();

  return kept.map((c, i) => ({
    startMs: c.startMs,
    endMs: i + 1 < kept.length ? kept[i + 1]!.startMs : durationMs,
    titleEn: c.titleEn.trim(),
    titleFa: c.titleFa.trim(),
    explanationFa: c.explanationFa.trim(),
    keyPoints: c.keyPoints.map((k) => k.trim()).filter(Boolean),
  }));
}

const normalizeForMatch = (s: string) =>
  s
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Start of the first segment where `term` occurs as whole words, or null. */
export function findOccurrence(segments: Seg[], term: string, preferMs?: number | null): number | null {
  const needle = normalizeForMatch(term);
  if (!needle) return null;
  const re = new RegExp(`(^| )${escapeRe(needle)}( |$)`);
  // A phrase may straddle a segment boundary: it then counts for the segment where it starts.
  const own = segments.map((s) => re.test(normalizeForMatch(s.text)));
  const hits: number[] = [];
  for (let i = 0; i < segments.length; i++) {
    const straddles = !own[i] && !own[i + 1] && i + 1 < segments.length && re.test(normalizeForMatch(`${segments[i]!.text} ${segments[i + 1]!.text}`));
    if (own[i] || straddles) hits.push(segments[i]!.startMs);
  }
  if (hits.length === 0) return null;
  if (preferMs == null) return hits[0]!;
  // The model's own timestamp picks between several occurrences.
  return hits.reduce((best, h) => (Math.abs(h - preferMs) < Math.abs(best - preferMs) ? h : best));
}

export const MAX_VOCABULARY = 40;

/**
 * Keep only terms that really occur in the transcript, with the occurrence time taken from
 * the transcript (not the model). Duplicates (case-insensitive) are dropped; at most 40 items.
 */
export function verifyVocabulary(ai: VocabularyAi, segments: Seg[], durationMs: number): VocabularyItemData[] {
  const seen = new Set<string>();
  const out: VocabularyItemData[] = [];
  for (const { start, ...item } of ai.items) {
    const term = item.term.trim().replace(/\s+/g, " ");
    const key = normalizeForMatch(term);
    if (!key || seen.has(key) || term.length > 80) continue;
    const prefer = parseClock(start);
    const occurrenceMs = findOccurrence(segments, term, prefer !== null && prefer <= durationMs ? prefer : null);
    if (occurrenceMs === null) continue;
    seen.add(key);
    out.push({ ...item, term, occurrenceMs });
    if (out.length >= MAX_VOCABULARY) break;
  }
  return out;
}

/** Document output: timestamps converted to ms and snapped, invalid ones removed (the text is kept). */
export function buildDocument(ai: DocumentAi, segments: Seg[], durationMs: number) {
  const time = (clock?: string) => {
    const ms = snapToSegment(segments, clock, durationMs);
    return ms === null ? {} : { startMs: ms };
  };
  const summary: Summary = {
    mainIdeas: ai.summary.mainIdeas.map((x) => ({ textFa: x.textFa, ...time(x.start) })),
    concepts: ai.summary.concepts.map((x) => ({ termEn: x.termEn, explanationFa: x.explanationFa, ...time(x.start) })),
    examples: ai.summary.examples.map((x) => ({ textFa: x.textFa, ...time(x.start) })),
    conclusionFa: ai.summary.conclusionFa,
  };
  const takeaways: Takeaway[] = ai.takeaways.map((x) => ({ textFa: x.textFa, ...time(x.start) }));
  return { overview: ai.overview, summary, takeaways };
}
