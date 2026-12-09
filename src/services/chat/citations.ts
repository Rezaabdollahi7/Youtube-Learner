import { formatTimestamp } from "@/lib/utils/digits";
import { parseClock, segmentAt } from "@/services/analysis/timecode";
import type { ChatSegment } from "./context";

export interface Citation {
  startMs: number;
  quote: string;
}

/** Where a timestamp's segment must start, at most, to count as matching it. */
const TOLERANCE_MS = 15_000;

/**
 * Validate the [mm:ss] markers in an answer against the transcript. A marker past the end
 * of the video, or with no segment starting within 15 s of it, is removed from the text;
 * valid ones are normalised to the segment start and returned as citations with a quote.
 */
export function validateCitations(content: string, segments: ChatSegment[], durationMs: number): { content: string; citations: Citation[] } {
  const citations = new Map<number, Citation>();
  const cleaned = content.replace(/\s?\[((?:\d{1,2}:)?\d{1,2}:\d{2})\]/g, (whole, clock: string) => {
    const ms = parseClock(clock);
    if (ms === null || ms > durationMs || segments.length === 0) return "";
    const seg = segments[segmentAt(segments, ms)]!;
    const next = segments[segmentAt(segments, ms) + 1];
    const near = Math.abs(seg.startMs - ms) <= TOLERANCE_MS || ms < seg.endMs || (next && Math.abs(next.startMs - ms) <= TOLERANCE_MS);
    if (!near) return "";
    if (!citations.has(seg.startMs)) citations.set(seg.startMs, { startMs: seg.startMs, quote: seg.text.slice(0, 200) });
    return `${whole.startsWith(" ") ? " " : ""}[${formatTimestamp(seg.startMs)}]`;
  });
  return { content: cleaned.trim(), citations: [...citations.values()].sort((a, b) => a.startMs - b.startMs) };
}
