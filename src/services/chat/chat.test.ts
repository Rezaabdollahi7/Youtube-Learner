import { describe, expect, it } from "vitest";
import { validateCitations } from "./citations";
import { buildChatContext, TRANSCRIPT_BUDGET_CHARS, tokens, type ChatVideo } from "./context";
import { parseTimeRefs } from "./time-refs";

const MIN = 60_000;

describe("parseTimeRefs", () => {
  it.each([
    ["دقیقهٔ ۱۵ چه گفت؟", [15 * MIN]],
    ["در دقیقه 3 و 20 ثانیه منظورش چه بود", [3 * MIN + 20_000]],
    ["۱۲ دقیقه و ۵ ثانیه", [12 * MIN + 5_000]],
    ["what happens at 12:30?", [12 * MIN + 30_000]],
    ["از 1:02:03 به بعد", [3_723_000]],
    ["ثانیهٔ ۴۰", [40_000]],
    ["اول ویدیو چه گفت و آخر ویدیو؟", [0, 120 * MIN - 90_000]],
    ["خلاصه کن", []],
  ])("%s", (q, expected) => {
    expect(parseTimeRefs(q, 120 * MIN)).toEqual(expected);
  });

  it("ignores times past the end of the video", () => {
    expect(parseTimeRefs("دقیقهٔ ۹۰", 60 * MIN)).toEqual([]);
  });
});

describe("tokens", () => {
  it("unifies Arabic/Persian letter variants and drops stopwords and half-spaces", () => {
    expect(tokens("تكنيك‌های يادگیری در ویدیو")).toEqual(["تکنیکهای", "یادگیری"]);
  });
});

function longVideo(): ChatVideo {
  // 60 minutes, one 10 s segment each, ~90 chars per line → well over the budget.
  const segments = Array.from({ length: 360 }, (_, i) => ({
    startMs: i * 10_000,
    endMs: i * 10_000 + 10_000,
    text: i === 200 ? "Here we discuss photosynthesis and chlorophyll in plants in detail." : `Filler sentence number ${i} about general things in the lecture, said slowly so that it takes ten seconds.`,
  }));
  const chapters = [
    { startMs: 0, endMs: 20 * MIN, titleEn: "Intro", titleFa: "مقدمه", explanationFa: "معرفی موضوع درس", keyPoints: ["آشنایی"] },
    { startMs: 20 * MIN, endMs: 40 * MIN, titleEn: "Biology", titleFa: "فتوسنتز گیاهان", explanationFa: "توضیح فتوسنتز و نقش کلروفیل", keyPoints: ["کلروفیل"] },
    { startMs: 40 * MIN, endMs: 60 * MIN, titleEn: "Wrap-up", titleFa: "جمع‌بندی", explanationFa: "مرور نکات", keyPoints: ["مرور"] },
  ];
  return { title: "Lecture", durationMs: 60 * MIN, overview: { titleFa: "درس", descriptionFa: "توضیح" }, chapters, segments };
}

describe("buildChatContext", () => {
  it("sends the whole transcript when it fits the budget", () => {
    const v = longVideo();
    const short = { ...v, segments: v.segments.slice(0, 30), durationMs: 5 * MIN };
    const { context, excerpted } = buildChatContext(short, "خلاصه کن", null);
    expect(excerpted).toBe(false);
    expect(context).toContain("[4:50] Filler sentence number 29");
  });

  it("excerpts long transcripts by time references, playback position and matching chapters", () => {
    const v = longVideo();
    const byTime = buildChatContext(v, "دقیقهٔ ۵۰ چه گفت؟", null);
    expect(byTime.excerpted).toBe(true);
    expect(byTime.context).toContain("[50:00]");
    expect(byTime.context).not.toContain("[30:00]");

    const byPosition = buildChatContext(v, "این قسمت را توضیح بده", 10 * MIN);
    expect(byPosition.context).toContain("[9:30]");

    const byChapter = buildChatContext(v, "فتوسنتز چطور کار می‌کند؟", null);
    expect(byChapter.context).toContain("[20:00]");
    expect(byChapter.context).toContain("photosynthesis");

    for (const r of [byTime, byPosition, byChapter]) {
      const transcript = r.context.split("Transcript excerpts")[1]!;
      expect(transcript.length).toBeLessThanOrEqual(TRANSCRIPT_BUDGET_CHARS + 200);
    }
  });

  it("always includes the chapter list and finds English words from the question", () => {
    const { context } = buildChatContext(longVideo(), "chlorophyll یعنی چه؟", null);
    expect(context).toContain("[20:00–40:00] Biology / فتوسنتز گیاهان");
    expect(context).toContain("[33:20] Here we discuss photosynthesis and chlorophyll");
  });
});

describe("validateCitations", () => {
  const segs = [
    { startMs: 0, endMs: 10_000, text: "Intro." },
    { startMs: 10_000, endMs: 70_000, text: "Main idea is spaced repetition." },
    { startMs: 70_000, endMs: 90_000, text: "Bye." },
  ];

  it("normalises valid markers to segment starts and quotes them", () => {
    const r = validateCitations("ایده اصلی تکرار است [0:15] و [1:10].", segs, 90_000);
    expect(r.content).toBe("ایده اصلی تکرار است [0:10] و [1:10].");
    expect(r.citations).toEqual([
      { startMs: 10_000, quote: "Main idea is spaced repetition." },
      { startMs: 70_000, quote: "Bye." },
    ]);
  });

  it("removes markers past the end or malformed", () => {
    const r = validateCitations("ادعا [5:00] و دیگری [0:75].", segs, 90_000);
    expect(r.content).toBe("ادعا و دیگری.");
    expect(r.citations).toEqual([]);
  });
});
