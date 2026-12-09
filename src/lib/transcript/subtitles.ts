import { AppError } from "@/lib/errors";
import { toFaDigits } from "@/lib/utils/digits";
import type { RawCue } from "./types";

/** Upload limits. A two-hour SRT is ~150 KB, so 1 MB is generous. */
export const SUBTITLE_MAX_BYTES = 1_000_000;
export const SUBTITLE_MAX_CUES = 20_000;
export const SUBTITLE_MIN_CUES = 3;
const MAX_TIMESTAMP_MS = 12 * 60 * 60 * 1000;
const MAX_REPORTED_ISSUES = 8;

export type SubtitleFormat = "srt" | "vtt";

export interface ParsedSubtitles {
  format: SubtitleFormat;
  cues: RawCue[];
}

// hh:mm:ss,mmm (SRT) or [hh:]mm:ss.mmm (VTT). SRT tolerates "." and VTT tolerates "," in the wild.
const TIME = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{2})[.,](\d{1,3})`;
const TIMING = new RegExp(String.raw`^\s*${TIME}\s*-->\s*${TIME}(?:\s+.*)?$`);

function toMs(h: string | undefined, m: string, s: string, frac: string): number | null {
  const mm = Number(m);
  const ss = Number(s);
  if (mm > 59 || ss > 59) return null;
  return Number(h ?? 0) * 3_600_000 + mm * 60_000 + ss * 1000 + Number(frac.padEnd(3, "0"));
}

const line = (n: number) => `خط ${toFaDigits(n)}`;

/** Decide the format from the file name and the content (content wins when it is explicit). */
export function detectFormat(fileName: string, text: string): SubtitleFormat | null {
  if (/^﻿?WEBVTT(?:[ \t].*)?$/m.test(text.split(/\r?\n/, 1)[0] ?? "")) return "vtt";
  const ext = fileName.toLowerCase().split(".").pop();
  if (ext === "vtt") return "vtt";
  if (ext === "srt") return "srt";
  return null;
}

/**
 * Parse and validate an SRT or VTT file. Throws AppError("INVALID_SUBTITLE_FILE") with
 * Persian, line-numbered `issues` for anything malformed — no partial imports.
 */
export function parseSubtitles(fileName: string, input: string): ParsedSubtitles {
  const issues: string[] = [];
  const fail = (extra?: string): never => {
    throw new AppError("INVALID_SUBTITLE_FILE", {
      status: 422,
      issues: [...issues.slice(0, MAX_REPORTED_ISSUES), ...(extra ? [extra] : [])],
      detail: issues.join("; ") || extra,
    });
  };

  if (input.includes("\u0000")) fail("فایل متنی نیست (محتوای باینری دارد).");
  if ((input.match(/�/g)?.length ?? 0) > 5) fail("کدگذاری فایل باید UTF-8 باشد.");
  const text = input.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  if (!text.trim()) fail("فایل خالی است.");

  const format = detectFormat(fileName, text);
  if (!format) fail("فرمت فایل باید SRT یا VTT باشد.");
  if (format === "vtt" && !/^WEBVTT(?:[ \t].*)?$/.test(text.split("\n", 1)[0] ?? "")) {
    fail("فایل VTT باید با «WEBVTT» شروع شود.");
  }

  const lines = text.split("\n");
  const cues: RawCue[] = [];
  let i = format === "vtt" ? 1 : 0;

  while (i < lines.length) {
    // skip blank lines between blocks
    while (i < lines.length && !lines[i]!.trim()) i++;
    if (i >= lines.length) break;
    const blockStart = i;
    const block: string[] = [];
    while (i < lines.length && lines[i]!.trim()) block.push(lines[i++]!);

    if (format === "vtt" && /^(NOTE|STYLE|REGION)\b/.test(block[0]!)) continue;

    // The timing line is the first or second line (after an optional cue number / identifier).
    const timingAt = block.findIndex((l) => l.includes("-->"));
    if (timingAt === -1 || timingAt > 1) {
      // Point at the line where the timing was expected (after a numeric cue id, if any).
      const expected = /^\d+$/.test(block[0]!.trim()) && block.length > 1 ? blockStart + 2 : blockStart + 1;
      issues.push(`${line(expected)}: زمان‌بندی (00:00:01,000 --> 00:00:03,000) پیدا نشد.`);
      continue;
    }
    if (format === "srt" && timingAt === 1 && !/^\d+$/.test(block[0]!.trim())) {
      issues.push(`${line(blockStart + 1)}: شمارهٔ زیرنویس باید عدد باشد.`);
      continue;
    }
    const timingLine = blockStart + timingAt + 1;
    const m = TIMING.exec(block[timingAt]!);
    if (!m) {
      issues.push(`${line(timingLine)}: قالب زمان نامعتبر است.`);
      continue;
    }
    const start = toMs(m[1], m[2]!, m[3]!, m[4]!);
    const end = toMs(m[5], m[6]!, m[7]!, m[8]!);
    if (start === null || end === null) {
      issues.push(`${line(timingLine)}: دقیقه یا ثانیه بیشتر از ۵۹ است.`);
      continue;
    }
    if (end <= start) {
      issues.push(`${line(timingLine)}: زمان پایان باید بعد از زمان شروع باشد.`);
      continue;
    }
    if (end > MAX_TIMESTAMP_MS) {
      issues.push(`${line(timingLine)}: زمان بیش از ۱۲ ساعت است.`);
      continue;
    }
    const cueText = block.slice(timingAt + 1).join("\n").trim();
    if (cueText) cues.push({ startMs: start, endMs: end, text: cueText });
    if (cues.length > SUBTITLE_MAX_CUES) fail(`تعداد زیرنویس‌ها بیش از ${toFaDigits(SUBTITLE_MAX_CUES)} است.`);
  }

  if (issues.length) fail(issues.length > MAX_REPORTED_ISSUES ? `و ${toFaDigits(issues.length - MAX_REPORTED_ISSUES)} مورد دیگر.` : undefined);
  if (cues.length < SUBTITLE_MIN_CUES) fail("زیرنویس قابل استفاده‌ای در فایل پیدا نشد.");

  // Badly ordered files are usually broken exports; small local disorder is tolerated (sorted later).
  let backwards = 0;
  for (let k = 1; k < cues.length; k++) if (cues[k]!.startMs + 1_000 < cues[k - 1]!.startMs) backwards++;
  if (backwards > Math.max(2, cues.length * 0.05)) fail("ترتیب زمانی زیرنویس‌ها به‌هم‌ریخته است.");

  return { format: format!, cues };
}

/**
 * Bytes → text. UTF-8 (with or without BOM) is expected; UTF-16 files exported by some
 * Windows tools are recognised by their BOM. Invalid bytes become U+FFFD, which
 * parseSubtitles reports as an encoding problem.
 */
export function decodeSubtitleBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  return new TextDecoder("utf-8").decode(bytes);
}

/** File-level checks done before reading the content. */
export function checkSubtitleFile(fileName: string, size: number) {
  if (size > SUBTITLE_MAX_BYTES) {
    throw new AppError("SUBTITLE_FILE_TOO_LARGE", {
      status: 413,
      issues: [`حداکثر حجم مجاز ${toFaDigits(SUBTITLE_MAX_BYTES / 1_000_000)} مگابایت است.`],
      detail: `${size} bytes`,
    });
  }
  if (!/\.(srt|vtt)$/i.test(fileName)) {
    throw new AppError("INVALID_SUBTITLE_FILE", { status: 422, issues: ["فقط فایل‌های ‎.srt‎ و ‎.vtt‎ پذیرفته می‌شوند."], detail: `name ${fileName}` });
  }
  if (size === 0) throw new AppError("INVALID_SUBTITLE_FILE", { status: 422, issues: ["فایل خالی است."], detail: "empty" });
}
