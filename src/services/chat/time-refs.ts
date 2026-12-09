import { toLatinDigits } from "@/lib/utils/digits";

/**
 * Times a question refers to, in ms: "12:30", «دقیقه ۱۵», «۱۵ دقیقه و ۲۰ ثانیه», «ثانیه ۴۰»,
 * «اول ویدیو», «آخر ویدیو». Returned in order of appearance, deduplicated.
 */
export function parseTimeRefs(question: string, durationMs: number): number[] {
  const q = toLatinDigits(question).replace(/‌/g, " ");
  const found: { at: number; ms: number }[] = [];
  const add = (at: number, ms: number) => {
    if (ms >= 0 && ms <= durationMs) found.push({ at, ms });
  };

  for (const m of q.matchAll(/\b(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\b/g)) {
    const [h, min, s] = [Number(m[1] ?? 0), Number(m[2]), Number(m[3])];
    if (s < 60) add(m.index, ((h * 60 + min) * 60 + s) * 1000);
  }
  // «دقیقهٔ ۱۵ (و ۲۰ ثانیه)» / «دقیقه 15»
  for (const m of q.matchAll(/دقیقه(?:ٔ|ی|‌ی)?\s*(\d{1,3})(?:\s*و\s*(\d{1,2})\s*ثانیه)?/g)) {
    add(m.index, Number(m[1]) * 60_000 + Number(m[2] ?? 0) * 1000);
  }
  // «۱۵ دقیقه (و ۲۰ ثانیه)» — "15 minutes in"
  for (const m of q.matchAll(/(\d{1,3})\s*دقیقه(?:\s*و\s*(\d{1,2})\s*ثانیه)?/g)) {
    add(m.index, Number(m[1]) * 60_000 + Number(m[2] ?? 0) * 1000);
  }
  for (const m of q.matchAll(/ثانیه(?:ٔ|ی)?\s*(\d{1,4})|(\d{1,4})\s*ثانیه/g)) {
    if (!/دقیقه/.test(q.slice(Math.max(0, m.index - 12), m.index))) add(m.index, Number(m[1] ?? m[2]) * 1000);
  }
  for (const m of q.matchAll(/(?:اول|ابتدای|شروع|اوایل)\s*(?:ویدیو|ویدئو|فیلم)/g)) add(m.index, 0);
  for (const m of q.matchAll(/(?:آخر|پایان|انتهای|اواخر)\s*(?:ویدیو|ویدئو|فیلم)/g)) add(m.index, Math.max(0, durationMs - 90_000));

  const out: number[] = [];
  for (const { ms } of found.sort((a, b) => a.at - b.at)) if (!out.some((x) => Math.abs(x - ms) < 5_000)) out.push(ms);
  return out;
}
