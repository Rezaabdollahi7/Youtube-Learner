import { formatTimestamp } from "@/lib/utils/digits";
import type { TranscriptSegment } from "@/lib/transcript/types";

/** "12:34" → 754000, "1:02:03" → 3723000. Returns null for anything else. */
export function parseClock(value: string): number | null {
  const m = /^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return null;
  const [h, min, s] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])];
  if (s > 59 || (m[1] !== undefined && min > 59)) return null;
  return ((h * 60 + min) * 60 + s) * 1000;
}

/** One line per segment, "[mm:ss] text" — the only form of the transcript the model sees. */
export const transcriptLine = (s: Pick<TranscriptSegment, "startMs" | "text">) => `[${formatTimestamp(s.startMs)}] ${s.text}`;

/**
 * Split the transcript into chunks of at most `maxChars` characters, on segment boundaries.
 * A single oversize segment becomes its own chunk.
 */
export function chunkSegments<T extends Pick<TranscriptSegment, "startMs" | "text">>(segments: T[], maxChars: number): T[][] {
  const chunks: T[][] = [];
  let current: T[] = [];
  let size = 0;
  for (const seg of segments) {
    const len = transcriptLine(seg).length + 1;
    if (current.length > 0 && size + len > maxChars) {
      chunks.push(current);
      current = [];
      size = 0;
    }
    current.push(seg);
    size += len;
  }
  if (current.length) chunks.push(current);
  return chunks;
}

/** Index of the segment containing `ms` (or the last one starting before it). */
export function segmentAt(segments: Pick<TranscriptSegment, "startMs">[], ms: number): number {
  let lo = 0;
  let hi = segments.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid]!.startMs <= ms) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
