import type { AiProvider } from "@/lib/ai/types";
import type { TranscriptSegment } from "@/lib/transcript/types";
import { formatTimestamp } from "@/lib/utils/digits";
import type { Chapter, Overview, Summary, Takeaway, VocabularyItemData } from "@/lib/validation/analysis";
import * as prompts from "@/prompts/analysis/v1";
import { chunkNotesAiSchema, documentAiSchema, timelineAiSchema, vocabularyAiSchema, type VocabularyAi } from "./ai-schemas";
import { buildChapters, buildDocument, MAX_VOCABULARY, verifyVocabulary } from "./postprocess";
import { chunkSegments, transcriptLine } from "./timecode";

/** Transcripts up to this size (~6k tokens) are analysed in one pass; longer ones are chunked. */
export const CHUNK_CHARS = 24_000;

export interface AnalysisInput {
  title: string;
  channel: string | null;
  segments: Pick<TranscriptSegment, "startMs" | "endMs" | "text">[];
  durationMs: number;
}

export interface AnalysisResult {
  overview: Overview;
  summary: Summary;
  takeaways: Takeaway[];
  chapters: Chapter[];
  vocabulary: VocabularyItemData[];
  model: string;
  promptVersion: string;
}

export interface EngineOptions {
  signal?: AbortSignal;
  /** Called with a fraction 0–1 as the AI calls finish. */
  onProgress?: (fraction: number) => void | Promise<void>;
  /** Parallel AI calls. Kept low for rate-limited free tiers. */
  concurrency?: number;
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!, i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

function chapterTarget(durationMs: number): string {
  const min = durationMs / 60_000;
  if (min <= 4) return "2–4 chapters";
  const lo = Math.max(3, Math.round(min / 5));
  const hi = Math.max(lo + 1, Math.min(30, Math.round(min / 2)));
  return `about ${lo}–${hi} chapters`;
}

/**
 * Turns a normalised transcript into the stored analysis. Independent of storage and of
 * where the transcript came from: it only sees segments.
 *
 *   short transcript:  document ─┐
 *                      timeline ─┼─ in parallel, on the transcript itself
 *                      vocabulary┘
 *   long transcript:   notes per chunk (map) → document + timeline from the notes (reduce);
 *                      vocabulary per chunk on the real text, merged.
 *
 * Every timestamp is checked against the transcript afterwards (postprocess.ts).
 */
export async function analyzeTranscript(ai: AiProvider, input: AnalysisInput, opts: EngineOptions = {}): Promise<AnalysisResult> {
  const { segments, durationMs } = input;
  if (segments.length === 0) throw new Error("analyzeTranscript: no segments");
  const concurrency = opts.concurrency ?? 2;
  const chunks = chunkSegments(segments, CHUNK_CHARS);
  const base = { title: input.title, channel: input.channel, durationLabel: formatTimestamp(durationMs) };
  const call = { system: prompts.SYSTEM, signal: opts.signal, temperature: 0.2 };

  const totalCalls = chunks.length === 1 ? 3 : chunks.length * 2 + 2;
  let done = 0;
  const tick = async () => {
    done++;
    await opts.onProgress?.(Math.min(1, done / totalCalls));
  };

  const vocabPerChunk = chunks.length === 1 ? MAX_VOCABULARY : Math.max(8, Math.ceil((MAX_VOCABULARY * 1.5) / chunks.length));
  const vocabularyFor = async (chunk: typeof segments): Promise<VocabularyAi> => {
    const { object } = await ai.generateObject({
      ...call,
      schema: vocabularyAiSchema,
      name: "video_vocabulary",
      maxOutputTokens: 8_000,
      prompt: prompts.vocabularyPrompt({ ...base, body: chunk.map(transcriptLine).join("\n"), fromNotes: false }, vocabPerChunk),
    });
    await tick();
    return object;
  };

  let reduceCtx: prompts.PromptContext;
  let vocabTasks: Promise<VocabularyAi[]>;
  if (chunks.length === 1) {
    reduceCtx = { ...base, body: segments.map(transcriptLine).join("\n"), fromNotes: false };
    vocabTasks = Promise.all([vocabularyFor(segments)]);
  } else {
    // Map: notes per chunk, then vocabulary per chunk.
    const notes = await mapLimit(chunks, concurrency, async (chunk, i) => {
      const { object } = await ai.generateObject({
        ...call,
        schema: chunkNotesAiSchema,
        name: "transcript_notes",
        maxOutputTokens: 4_000,
        prompt: prompts.chunkNotesPrompt({ ...base, body: chunk.map(transcriptLine).join("\n") }, i + 1, chunks.length),
      });
      await tick();
      return object;
    });
    const lines = notes.flatMap((n) => [
      ...n.points.map((p) => ({ start: p.start, line: `[${p.start}] ${p.text}` })),
      ...n.chapterCandidates.map((c) => ({ start: c.start, line: `[${c.start}] (new topic) ${c.titleEn}` })),
    ]);
    reduceCtx = { ...base, body: lines.map((l) => l.line).join("\n"), fromNotes: true };
    vocabTasks = mapLimit(chunks, concurrency, vocabularyFor);
  }

  const [doc, timeline, vocabParts] = await Promise.all([
    ai
      .generateObject({ ...call, schema: documentAiSchema, name: "video_document", maxOutputTokens: 8_000, prompt: prompts.documentPrompt(reduceCtx) })
      .then(async (r) => (await tick(), r.object)),
    ai
      .generateObject({
        ...call,
        schema: timelineAiSchema,
        name: "video_timeline",
        maxOutputTokens: 8_000,
        prompt: prompts.timelinePrompt(reduceCtx, chapterTarget(durationMs)),
      })
      .then(async (r) => (await tick(), r.object)),
    vocabTasks,
  ]);

  const document = buildDocument(doc, segments, durationMs);
  let chapters = buildChapters(timeline, segments, durationMs);
  if (chapters.length === 0) {
    // The model gave no usable timestamps; one chapter for the whole video still lets the UI work.
    const first = timeline.chapters[0]!;
    chapters = [{ startMs: 0, endMs: durationMs, titleEn: first.titleEn, titleFa: first.titleFa, explanationFa: first.explanationFa, keyPoints: first.keyPoints }];
  }
  const vocabulary = verifyVocabulary({ items: vocabParts.flatMap((v) => v.items) }, segments, durationMs);

  return { ...document, chapters, vocabulary, model: ai.model, promptVersion: prompts.PROMPT_VERSION };
}
