export const WORKSPACE_TABS = ["overview", "timeline", "vocabulary", "transcript", "notes"] as const;
export type WorkspaceTab = (typeof WORKSPACE_TABS)[number];

export const LEVEL_FA = { BEGINNER: "مقدماتی", INTERMEDIATE: "متوسط", ADVANCED: "پیشرفته" } as const;
export const CATEGORY_FA = { VOCABULARY: "واژه", IDIOM: "اصطلاح", EXPRESSION: "عبارت", TECHNICAL: "تخصصی" } as const;
export type Level = keyof typeof LEVEL_FA;
export type Category = keyof typeof CATEGORY_FA;

/** Index of the chapter playing at `ms` (chapters are contiguous and ordered). */
export function chapterAt(chapters: { startMs: number }[], ms: number): number {
  let i = -1;
  for (let k = 0; k < chapters.length; k++) if (chapters[k]!.startMs <= ms) i = k;
  return Math.max(0, i);
}

/** Index of the transcript segment playing at `ms`, or -1 before the first one. */
export function segmentIndexAt(segments: { startMs: number }[], ms: number): number {
  let lo = 0;
  let hi = segments.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (segments[mid]!.startMs <= ms) {
      ans = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return ans;
}
