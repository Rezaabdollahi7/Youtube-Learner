import { vi } from "vitest";
import type { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import type { AiProvider, GenerateObjectOptions } from "@/lib/ai/types";

/** "[m:ss]" markers in a prompt, in order. */
export const markersIn = (prompt: string) => [...prompt.matchAll(/^\[(\d{1,2}:\d{2}(?::\d{2})?)\]/gm)].map((m) => m[1]!);

type Handler = (prompt: string) => unknown;

/**
 * Deterministic stand-in for an AI provider in tests. Each structured call is answered by
 * a handler chosen by the call's `name`; the answer is validated with the caller's schema
 * exactly as a real adapter would, so malformed fake output fails loudly.
 */
export function fakeAi(
  handlers: Partial<Record<string, Handler | AiError>> = {},
  /** What streamText yields: chunks, or an error thrown after the given chunks. */
  stream: { chunks?: string[]; error?: AiError } = {},
): AiProvider & { calls: string[]; streamed: { system: string; prompt: unknown }[] } {
  const all: Record<string, Handler | AiError | undefined> = { ...defaultHandlers, ...handlers };
  const calls: string[] = [];
  const streamed: { system: string; prompt: unknown }[] = [];
  return {
    id: "fake",
    model: "fake-model",
    calls,
    streamed,
    async generateObject<T extends z.ZodType>(opts: GenerateObjectOptions<T>) {
      calls.push(opts.name);
      const h = all[opts.name];
      if (!h) throw new Error(`fakeAi: no handler for ${opts.name}`);
      if (h instanceof AiError) throw h;
      const prompt = typeof opts.prompt === "string" ? opts.prompt : opts.prompt.map((t) => t.content).join("\n");
      return { object: opts.schema.parse(h(prompt)) as z.infer<T>, usage: {} };
    },
    generateText: vi.fn(async () => ({ text: "", usage: {} })),
    streamText: (opts) =>
      (async function* () {
        streamed.push({ system: opts.system, prompt: opts.prompt });
        for (const c of stream.chunks ?? ["Answer."]) yield c;
        if (stream.error) throw stream.error;
      })(),
  };
}

const defaultHandlers: Record<string, Handler> = {
  video_document: (p) => {
    const m = markersIn(p);
    return {
      overview: {
        titleFa: "سه عادت برای یادگیری سریع‌تر",
        descriptionFa: "توضیح سه عادت یادگیری.",
        mainTopicFa: "روش‌های یادگیری",
        objectiveFa: "آشنایی با سه عادت",
        level: "BEGINNER",
        learningValue: { score: 4, reasonFa: "کاربردی است." },
      },
      summary: {
        mainIdeas: [{ textFa: "یادآوری فعال", start: m[4] }, { textFa: "زمان نامعتبر", start: "99:59" }],
        concepts: [{ termEn: "active recall", explanationFa: "بازیابی از حافظه", start: m[4] }],
        examples: [],
        conclusionFa: "خودتان را بیازمایید.",
      },
      takeaways: [{ textFa: "قبل از آماده بودن خودتان را بیازمایید.", start: m.at(-2) }],
    };
  },
  video_timeline: (p) => {
    const m = markersIn(p);
    const pick = (f: number) => m[Math.floor((m.length - 1) * f)]!;
    return {
      chapters: [
        { start: m[1]!, titleEn: "Intro", titleFa: "مقدمه", explanationFa: "معرفی", keyPoints: ["سه عادت"] },
        { start: pick(0.3), titleEn: "Active recall", titleFa: "یادآوری فعال", explanationFa: "توضیح", keyPoints: ["آزمون"] },
        { start: pick(0.3), titleEn: "Duplicate", titleFa: "تکراری", explanationFa: "تکراری", keyPoints: ["x"] },
        { start: pick(0.6), titleEn: "Spaced repetition", titleFa: "تکرار فاصله‌دار", explanationFa: "توضیح", keyPoints: ["مرور"] },
        { start: "88:00", titleEn: "Invented", titleFa: "ساختگی", explanationFa: "ساختگی", keyPoints: ["x"] },
      ],
    };
  },
  video_vocabulary: (p) => {
    const m = markersIn(p);
    const item = (term: string, category = "EXPRESSION") => ({
      term,
      category,
      meaningFa: "معنی",
      definitionEn: "definition",
      exampleEn: "An example.",
      contextFa: "کاربرد",
      difficulty: "INTERMEDIATE",
      start: m[0] ?? "0:00",
    });
    const terms = ["rule of thumb", "cramming", "Spaced Repetition", "spaced repetition", "get to the bottom of", "serendipity"];
    return { items: terms.filter((t) => t === "serendipity" || p.toLowerCase().includes(t.toLowerCase())).map((t) => item(t)) };
  },
  transcript_notes: (p) => {
    const m = markersIn(p);
    return {
      points: m.slice(0, 5).map((start) => ({ start, text: `note at ${start}` })),
      chapterCandidates: [{ start: m[0]!, titleEn: "part start" }],
    };
  },
};
