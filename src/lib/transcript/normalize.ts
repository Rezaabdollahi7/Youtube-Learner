import type { NormalizedTranscript, RawCue, RawTranscript, TranscriptSegment } from "./types";

/** Segments are merged up to this length, and split at sentence ends once past the minimum. */
const MIN_SEGMENT_MS = 4_000;
const MAX_SEGMENT_MS = 15_000;
const MAX_SEGMENT_CHARS = 320;
/** A silence longer than this always starts a new segment. */
const GAP_BREAK_MS = 2_500;

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  "#39": "'",
};

/** Decode entities, strip markup and sound tags, collapse whitespace. Returns "" for non-speech cues. */
export function cleanCueText(raw: string): string {
  let t = raw
    .replace(/<[^>]*>/g, "") // <i>, <c.colorE5E5E5>, <v Speaker>, <00:00:01.000> karaoke tags
    .replace(/\{\\[^}]*\}/g, " ") // SSA-style {\an8}
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
      if (ENTITIES[e.toLowerCase()]) return ENTITIES[e.toLowerCase()]!;
      if (e.startsWith("#x")) return String.fromCodePoint(parseInt(e.slice(2), 16));
      if (e.startsWith("#")) return String.fromCodePoint(Number(e.slice(1)));
      return m;
    })
    .replace(/\[(?:[^\]]{0,40})\]/g, " ") // [Music], [Applause], [Laughter]
    .replace(/\((?:music|applause|laughter|laughs|inaudible)\)/gi, " ")
    .replace(/^\s*>>\s*/, "") // speaker-change marker in YouTube captions
    .replace(/♪+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  // A cue left with only punctuation is not speech.
  if (!/[\p{L}\p{N}]/u.test(t)) t = "";
  return t;
}

/**
 * Remove the "rolling" duplication of auto-generated captions, where each cue repeats
 * the tail of the previous one ("so today we" → "today we are going").
 */
function dropOverlap(prev: string, next: string): string {
  const a = prev.toLowerCase().split(" ");
  const b = next.split(" ");
  const bl = next.toLowerCase().split(" ");
  for (let k = Math.min(a.length, bl.length); k >= 2; k--) {
    if (a.slice(-k).join(" ") === bl.slice(0, k).join(" ")) return b.slice(k).join(" ");
  }
  return next;
}

const endsSentence = (t: string) => /[.!?…]["')\]]?$/.test(t);

/**
 * Turn any source's cues into ordered, non-overlapping segments of a few seconds each,
 * with clean text. Pure and deterministic — shared by every transcript source.
 */
export function normalizeTranscript(raw: RawTranscript): NormalizedTranscript {
  const cues: RawCue[] = raw.cues
    .filter((c) => Number.isFinite(c.startMs) && Number.isFinite(c.endMs) && c.startMs >= 0)
    .map((c) => ({ startMs: Math.round(c.startMs), endMs: Math.round(Math.max(c.endMs, c.startMs)), text: cleanCueText(c.text) }))
    .filter((c) => c.text)
    .sort((x, y) => x.startMs - y.startMs || x.endMs - y.endMs);

  const segments: TranscriptSegment[] = [];
  let cur: { startMs: number; endMs: number; text: string } | null = null;
  let lastText = "";

  for (const cue of cues) {
    let text = dropOverlap(lastText, cue.text);
    if (text === lastText) text = ""; // exact repeat
    lastText = cue.text;
    if (!text) {
      if (cur) cur.endMs = Math.max(cur.endMs, cue.endMs);
      continue;
    }
    if (cur) {
      const length = cue.endMs - cur.startMs;
      const gap = cue.startMs - cur.endMs;
      const shouldBreak =
        gap > GAP_BREAK_MS ||
        length > MAX_SEGMENT_MS ||
        cur.text.length + text.length > MAX_SEGMENT_CHARS ||
        (endsSentence(cur.text) && cur.endMs - cur.startMs >= MIN_SEGMENT_MS);
      if (!shouldBreak) {
        cur.text = `${cur.text} ${text}`;
        cur.endMs = Math.max(cur.endMs, cue.endMs);
        continue;
      }
      segments.push({ index: segments.length, ...cur });
    }
    cur = { startMs: cue.startMs, endMs: cue.endMs, text };
  }
  if (cur) segments.push({ index: segments.length, ...cur });

  // Guarantee no overlap: a segment ends no later than the next one starts.
  for (let i = 0; i < segments.length - 1; i++) {
    const s = segments[i]!;
    const next = segments[i + 1]!;
    if (s.endMs > next.startMs) s.endMs = Math.max(s.startMs, next.startMs);
  }

  return {
    language: raw.language,
    source: raw.source,
    segments,
    durationMs: segments.at(-1)?.endMs ?? 0,
  };
}

/** Rough English check: share of Latin letters among all letters. */
export function looksEnglish(segments: { text: string }[]): boolean {
  const sample = segments
    .slice(0, 200)
    .map((s) => s.text)
    .join(" ");
  const letters = sample.match(/\p{L}/gu)?.length ?? 0;
  if (letters < 20) return false;
  const latin = sample.match(/[A-Za-z]/g)?.length ?? 0;
  return latin / letters >= 0.8;
}
