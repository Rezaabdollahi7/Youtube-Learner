import { formatTimestamp } from "@/lib/utils/digits";
import { transcriptLine } from "@/services/analysis/timecode";
import { parseTimeRefs } from "./time-refs";

export interface ChatSegment {
  startMs: number;
  endMs: number;
  text: string;
}
export interface ChatChapter {
  startMs: number;
  endMs: number;
  titleEn: string;
  titleFa: string;
  explanationFa: string;
  keyPoints: string[];
}
export interface ChatVideo {
  title: string;
  durationMs: number;
  overview: { titleFa: string; descriptionFa: string } | null;
  chapters: ChatChapter[];
  segments: ChatSegment[];
}

/** Transcripts up to this size (~30 min of speech) are sent whole; longer ones are excerpted. */
export const TRANSCRIPT_BUDGET_CHARS = 32_000;
const WINDOW_MS = 75_000;
const MAX_CHAPTER_CHARS = 9_000;

const STOP = new Set(
  "در از به با که این آن را و یا تا برای چه چی چرا چطور چگونه کجا کی است هست بود شد می را هم یک ها های ای ی من تو او ما شما آنها ویدیو ویدئو گفت میگه میگوید درباره مورد توضیح بده بگو لطفا لطفاً the a an of to in and or is are was what how why does do about".split(" "),
);

/** Lower-case word tokens with Persian letter variants unified and half-spaces removed. */
export function tokens(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[يى]/g, "ی")
    .replace(/ك/g, "ک")
    .replace(/[‌ً-ٰٟ]/g, "")
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length >= 2 && !STOP.has(t));
}

const related = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a)));

/** How well a chapter's Persian and English text matches the question. */
function chapterScore(q: string[], c: ChatChapter): number {
  const doc = tokens(`${c.titleFa} ${c.titleEn} ${c.titleFa} ${c.explanationFa} ${c.keyPoints.join(" ")}`);
  let score = 0;
  for (const t of new Set(q)) if (doc.some((d) => related(t, d))) score += 1 + Math.min(t.length, 8) / 8;
  return score;
}

interface Range {
  from: number;
  to: number; // segment indices, inclusive
}

function indexAt(segments: ChatSegment[], ms: number): number {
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

/**
 * The context the tutor answers from: the overview, the chapter list, and the transcript —
 * whole when it fits, otherwise excerpts chosen deterministically, in priority order:
 *  1. times named in the question («دقیقه ۱۵», 12:30, «آخر ویدیو»),
 *  2. where the learner is in the video right now,
 *  3. the chapters whose Persian/English text best matches the question,
 *  4. transcript lines containing English words from the question.
 */
export function buildChatContext(video: ChatVideo, question: string, currentMs: number | null): { context: string; excerpted: boolean } {
  const { segments, chapters } = video;
  const head = [
    `Video: ${video.title} (duration ${formatTimestamp(video.durationMs)})`,
    video.overview ? `Persian overview: ${video.overview.titleFa} — ${video.overview.descriptionFa}` : null,
    "",
    "Chapters:",
    ...chapters.map((c) => `- [${formatTimestamp(c.startMs)}–${formatTimestamp(c.endMs)}] ${c.titleEn} / ${c.titleFa}: ${c.explanationFa}`),
  ].filter((l) => l !== null);

  const all = segments.map(transcriptLine);
  const total = all.reduce((n, l) => n + l.length + 1, 0);
  if (total <= TRANSCRIPT_BUDGET_CHARS) {
    return { context: [...head, "", "Transcript:", ...all].join("\n"), excerpted: false };
  }

  const ranges: Range[] = [];
  const around = (ms: number, before = WINDOW_MS / 3, after = WINDOW_MS) => {
    ranges.push({ from: indexAt(segments, Math.max(0, ms - before)), to: indexAt(segments, ms + after) });
  };
  for (const ms of parseTimeRefs(question, video.durationMs)) around(ms);
  if (currentMs !== null) around(currentMs, WINDOW_MS, WINDOW_MS / 2);

  const q = tokens(question);
  const ranked = chapters
    .map((c) => ({ c, score: chapterScore(q, c) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 2);
  for (const { c } of ranked) {
    const from = indexAt(segments, c.startMs);
    let to = from;
    let size = 0;
    while (to + 1 < segments.length && segments[to + 1]!.startMs < c.endMs && size < MAX_CHAPTER_CHARS) size += all[++to]!.length;
    ranges.push({ from, to });
  }

  const latin = q.filter((t) => /^[a-z][a-z'-]{2,}$/.test(t));
  if (latin.length) {
    const hits = segments
      .map((s, i) => ({ i, n: latin.filter((t) => s.text.toLowerCase().includes(t)).length }))
      .filter((h) => h.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 6);
    for (const h of hits) ranges.push({ from: Math.max(0, h.i - 2), to: Math.min(segments.length - 1, h.i + 3) });
  }
  if (ranges.length === 0) ranges.push({ from: 0, to: indexAt(segments, WINDOW_MS * 2) }); // nothing matched: the opening

  // Take ranges in priority order until the budget is used, then print them in video order.
  const chosen = new Set<number>();
  let used = 0;
  outer: for (const r of ranges) {
    for (let i = r.from; i <= r.to; i++) {
      if (chosen.has(i)) continue;
      if (used + all[i]!.length > TRANSCRIPT_BUDGET_CHARS) break outer;
      chosen.add(i);
      used += all[i]!.length + 1;
    }
  }
  const lines: string[] = [];
  let prev = -2;
  for (const i of [...chosen].sort((a, b) => a - b)) {
    if (i !== prev + 1) lines.push("…");
    lines.push(all[i]!);
    prev = i;
  }
  return {
    context: [...head, "", "Transcript excerpts (the video is longer; only these parts are shown):", ...lines].join("\n"),
    excerpted: true,
  };
}
