import { AiError } from "@/lib/ai/errors";
import type { OpenAICompatibleProvider } from "@/lib/ai/providers/openai-compatible";
import { chatSystemPrompt } from "@/prompts/chat/v1";
import { analyzeTranscript } from "@/services/analysis/engine";
import { validateCitations } from "@/services/chat/citations";
import { buildChatContext, type ChatVideo } from "@/services/chat/context";

/**
 * The provider test suite: the same harmless prompts for every provider, so results are
 * comparable. Used by the AI provider manager (UI), its API and `npm run ai:providers`.
 * Nothing here contains user data: the "video" is a synthetic transcript written for the tests.
 */

import type { CaseId } from "./catalog";

export type { CaseId } from "./catalog";

export interface CheckResult {
  id: string;
  label: string;
  ok: boolean;
  /** "required" checks decide whether the case passed; "info" ones are reported only. */
  severity: "required" | "info";
  detail?: string;
}

export interface CaseResult {
  caseId: CaseId;
  ok: boolean;
  latencyMs: number;
  firstTokenMs?: number;
  chunks?: number;
  outputChars: number;
  /** The model the endpoint said answered, when it reports one. */
  servedModel?: string;
  /** Start of the output, for the UI (key-redacted by the runner). */
  preview: string;
  checks: CheckResult[];
  error?: { code: string; message: string };
  /** Case-specific numbers (e.g. Persian letter ratio). */
  metrics?: Record<string, number>;
}

export interface CaseContext {
  /** Provider for this case, with retries disabled so every failure is visible. */
  provider: OpenAICompatibleProvider;
  /** Builds a provider with a different model (invalid-model probe). */
  withModel: (model: string) => OpenAICompatibleProvider;
  model: string;
  signal?: AbortSignal;
}

type CaseOutcome = Omit<CaseResult, "caseId" | "ok" | "latencyMs" | "error"> & { latencyMs?: number };

export interface TestCase {
  id: CaseId;
  label: string;
  description: string;
  /** Part of the standard comparison (the six workload cases + connectivity). */
  standard: boolean;
  run: (ctx: CaseContext) => Promise<CaseOutcome>;
}

// --- text metrics ----------------------------------------------------------------------------

const PERSIAN_LETTER = /[؀-ۿ]/g;
const LATIN_LETTER = /[A-Za-z]/g;
const ZWNJ = "‌";
/** Characters that should never appear in a Persian answer (CJK, Cyrillic, replacement char). */
const FOREIGN = /[Ѐ-ӿ぀-ヿ一-鿿가-힯�]/;

export function persianRatio(text: string): number {
  const fa = text.match(PERSIAN_LETTER)?.length ?? 0;
  const en = text.match(LATIN_LETTER)?.length ?? 0;
  return fa + en === 0 ? 0 : fa / (fa + en);
}

const endsCleanly = (text: string) => /[.!?؟。»"')\]*`]\s*$/.test(text.trim());
const check = (id: string, label: string, ok: boolean, detail?: string, severity: CheckResult["severity"] = "required"): CheckResult => ({
  id,
  label,
  ok,
  severity,
  detail,
});
const round2 = (n: number) => Math.round(n * 100) / 100;

function persianChecks(text: string): { checks: CheckResult[]; metrics: Record<string, number> } {
  const ratio = persianRatio(text);
  return {
    metrics: { persianRatio: round2(ratio), zwnj: text.split(ZWNJ).length - 1 },
    checks: [
      check("persian", "Answer is in Persian", ratio >= 0.8, `Persian letters: ${Math.round(ratio * 100)}%`),
      check("no_foreign", "No stray characters from other scripts", !FOREIGN.test(text)),
      check("zwnj", "Uses the half-space (ZWNJ) as written Persian does", text.includes(ZWNJ), undefined, "info"),
    ],
  };
}

// --- synthetic material ----------------------------------------------------------------------

/** A made-up 3-minute lesson (why leaves change colour). 10 s per line. */
const LESSON_LINES = [
  "Hi everyone, welcome back. Today we're asking a simple question: why do leaves change colour in autumn?",
  "Leaves look green most of the year because they are packed with a pigment called chlorophyll.",
  "Chlorophyll captures sunlight, and the plant uses that energy to turn water and carbon dioxide into sugar.",
  "This process is called photosynthesis, and it is how the tree feeds itself all summer long.",
  "But chlorophyll is fragile. The tree has to keep producing it, and that takes a lot of energy.",
  "In autumn the days get shorter and colder, so the tree slows down and stops making new chlorophyll.",
  "As the green fades, other pigments that were hiding underneath become visible.",
  "Carotenoids give us the yellow and orange colours. They were in the leaf the whole time.",
  "Red and purple are different. Those come from anthocyanins, which some trees actually produce in autumn.",
  "Scientists think anthocyanins may act like a sunscreen, protecting the leaf while the tree pulls nutrients back.",
  "Weather matters too. Sunny days and cool nights tend to produce the brightest reds.",
  "A warm, cloudy autumn usually gives duller colours, and an early frost can end the show quickly.",
  "Eventually the tree grows a thin layer of cells where the leaf meets the branch, called the abscission layer.",
  "That layer cuts the leaf off, and it falls. The tree has already saved most of the useful nutrients.",
  "So the colours are not decoration. They are a side effect of the tree preparing for winter.",
  "Here's a quick recap: green comes from chlorophyll, yellow and orange from carotenoids, red from anthocyanins.",
  "Next time you go for a walk in autumn, try to guess which pigment is behind each colour you see.",
  "Thanks for watching, and see you in the next lesson.",
];
export const LESSON_SEGMENTS = LESSON_LINES.map((text, i) => ({ startMs: i * 10_000, endMs: (i + 1) * 10_000, text }));
const LESSON_MS = LESSON_SEGMENTS.length * 10_000;

const lessonVideo: ChatVideo = {
  title: "Why do leaves change colour in autumn?",
  durationMs: LESSON_MS,
  overview: { titleFa: "چرا برگ‌ها در پاییز تغییر رنگ می‌دهند؟", descriptionFa: "درسی کوتاه دربارهٔ رنگدانه‌های برگ و آماده شدن درخت برای زمستان." },
  chapters: [],
  segments: LESSON_SEGMENTS,
};

// --- the cases -------------------------------------------------------------------------------

async function streamCollect(provider: OpenAICompatibleProvider, opts: Parameters<OpenAICompatibleProvider["streamText"]>[0]) {
  const started = Date.now();
  let text = "";
  let chunks = 0;
  let firstTokenMs: number | undefined;
  for await (const c of provider.streamText(opts)) {
    if (firstTokenMs === undefined) firstTokenMs = Date.now() - started;
    chunks++;
    text += c;
  }
  return { text, chunks, firstTokenMs, latencyMs: Date.now() - started };
}

export const TEST_CASES: TestCase[] = [
  {
    id: "connectivity",
    label: "Connectivity and model list",
    description: "GET /models: the endpoint answers, the key is accepted, and the configured model is advertised.",
    standard: true,
    async run({ provider, model, signal }) {
      const models = await provider.listModels(15_000, signal);
      const listed = models === null ? null : models.includes(model);
      return {
        outputChars: 0,
        preview: models === null ? "(endpoint has no /models list)" : models.slice(0, 40).join("\n"),
        metrics: { models: models?.length ?? -1 },
        checks: [
          check("reachable", "Endpoint reachable, key accepted", true),
          check(
            "model_listed",
            "Configured model is advertised by /models",
            listed !== false,
            listed === null ? "/models not available" : listed ? undefined : `"${model}" is not in the list`,
            "info",
          ),
        ],
      };
    },
  },
  {
    id: "simple_en",
    label: "Simple English question",
    description: "A short factual answer in English.",
    standard: true,
    async run({ provider, model, signal }) {
      const r = await provider.generateText({
        system: "You are a concise science teacher. Answer in English in two or three sentences.",
        prompt: "Why is the sky blue?",
        purpose: "test:simple_en",
        maxOutputTokens: 600,
        temperature: 0.2,
        signal,
      });
      return {
        outputChars: r.text.length,
        preview: r.text,
        servedModel: r.servedModel,
        checks: [
          check("non_empty", "Non-empty answer", r.text.trim().length > 20),
          check("relevant", "Mentions light scattering", /scatter/i.test(r.text)),
          check("english", "Answer is in English", persianRatio(r.text) < 0.1),
          servedModelCheck(model, r.servedModel),
        ],
      };
    },
  },
  {
    id: "persian",
    label: "Persian question",
    description: "A Persian answer: script, fluency markers (half-space) and no stray characters.",
    standard: true,
    async run({ provider, model, signal }) {
      const r = await provider.generateText({
        system: "تو یک معلم صبور هستی. فقط به زبان فارسی روان و طبیعی پاسخ بده.",
        prompt: "در چهار یا پنج جمله توضیح بده چرا خواب کافی برای یادگیری و به خاطر سپردن مطالب مهم است.",
        purpose: "test:persian",
        maxOutputTokens: 1_200,
        temperature: 0.3,
        signal,
      });
      const fa = persianChecks(r.text);
      return {
        outputChars: r.text.length,
        preview: r.text,
        servedModel: r.servedModel,
        metrics: fa.metrics,
        checks: [check("non_empty", "Non-empty answer", r.text.trim().length > 40), ...fa.checks, servedModelCheck(model, r.servedModel)],
      };
    },
  },
  {
    id: "long_form",
    label: "Long-form response",
    description: "About 900 words with headings: is the full answer delivered, or cut off?",
    standard: true,
    async run({ provider, model, signal }) {
      const r = await provider.generateText({
        system: "You write clear, well-structured study guides in English using Markdown.",
        prompt:
          "Write a study guide of about 900 words on how spaced repetition works. Use exactly five sections, each starting " +
          "with a '## ' heading, and finish with a short '## Conclusion' section.",
        purpose: "test:long_form",
        maxOutputTokens: 4_000,
        temperature: 0.4,
        signal,
      });
      const words = r.text.trim().split(/\s+/).length;
      const headings = r.text.match(/^#{1,3} /gm)?.length ?? 0;
      return {
        outputChars: r.text.length,
        preview: r.text,
        servedModel: r.servedModel,
        metrics: { words, headings },
        checks: [
          check("length", "At least 600 words", words >= 600, `${words} words`),
          check("structure", "Has the requested sections", headings >= 5, `${headings} headings`),
          check("conclusion", "Reaches the conclusion", /conclusion/i.test(r.text.slice(-1_500))),
          check("ends", "Ends with a complete sentence", endsCleanly(r.text), r.text.trim().slice(-60)),
        ],
      };
    },
  },
  {
    id: "streaming",
    label: "Streaming response",
    description: "Text arrives incrementally (time to first token, number of chunks) and the stream completes.",
    standard: true,
    async run({ provider, signal }) {
      const r = await streamCollect(provider, {
        system: "Follow the instructions exactly.",
        prompt: "Count from one to twenty in English words, one number per line, and nothing else.",
        purpose: "test:streaming",
        maxOutputTokens: 600,
        temperature: 0,
        signal,
      });
      return {
        outputChars: r.text.length,
        preview: r.text,
        firstTokenMs: r.firstTokenMs,
        chunks: r.chunks,
        latencyMs: r.latencyMs,
        metrics: { chunks: r.chunks, firstTokenMs: r.firstTokenMs ?? -1 },
        checks: [
          check("incremental", "Arrives in several chunks (real streaming)", r.chunks >= 3, `${r.chunks} chunks`),
          check("complete", "Stream completed (reaches twenty)", /twenty/i.test(r.text)),
        ],
      };
    },
  },
  {
    id: "analysis",
    label: "Simulated video analysis",
    description:
      "The app's real analysis on a synthetic 3-minute transcript: three structured JSON calls (overview, chapters, vocabulary) with schema validation and repair.",
    standard: true,
    async run({ provider, signal }) {
      const r = await analyzeTranscript(provider, { title: lessonVideo.title, channel: "Test Channel", segments: LESSON_SEGMENTS, durationMs: LESSON_MS }, { signal });
      const inTranscript = r.vocabulary.filter((v) => LESSON_LINES.some((l) => l.toLowerCase().includes(v.term.toLowerCase()))).length;
      const faText = [r.overview.titleFa, r.overview.descriptionFa, ...r.chapters.map((c) => c.titleFa + " " + c.explanationFa)].join(" ");
      const ratio = persianRatio(faText);
      const preview = JSON.stringify(
        { overview: r.overview, chapters: r.chapters.map((c) => ({ startMs: c.startMs, titleFa: c.titleFa })), vocabulary: r.vocabulary.map((v) => `${v.term}: ${v.meaningFa}`) },
        null,
        2,
      );
      return {
        outputChars: preview.length,
        preview,
        metrics: { chapters: r.chapters.length, vocabulary: r.vocabulary.length, persianRatio: round2(ratio) },
        checks: [
          check("json", "Valid JSON matching the schemas", true),
          check("chapters", "At least 2 chapters inside the video", r.chapters.length >= 2 && r.chapters.every((c) => c.startMs < LESSON_MS), `${r.chapters.length} chapters`),
          check("vocabulary", "At least 4 vocabulary items from the transcript", inTranscript >= 4, `${inTranscript}/${r.vocabulary.length} found in transcript`),
          check("persian", "Persian fields are Persian", ratio >= 0.8, `${Math.round(ratio * 100)}%`),
        ],
      };
    },
  },
  {
    id: "chat",
    label: "Simulated learning chat",
    description: "The app's real tutor prompt with a follow-up question: Persian answer with valid [m:ss] citations.",
    standard: true,
    async run({ provider, signal }) {
      const { context, excerpted } = buildChatContext(lessonVideo, "Where do the red colours come from?", null);
      const r = await streamCollect(provider, {
        system: chatSystemPrompt(context, excerpted),
        purpose: "test:chat",
        prompt: [
          { role: "user", content: "این ویدیو درباره چیست؟" },
          { role: "assistant", content: "این ویدیو توضیح می‌دهد چرا برگ درختان در پاییز تغییر رنگ می‌دهند [0:00]." },
          { role: "user", content: "رنگ قرمز برگ‌ها از کجا می‌آید و چرا بعضی سال‌ها پررنگ‌تر است؟" },
        ],
        temperature: 0.3,
        maxOutputTokens: 1_500,
        signal,
      });
      const { citations } = validateCitations(r.text, LESSON_SEGMENTS, LESSON_MS);
      const fa = persianChecks(r.text);
      return {
        outputChars: r.text.length,
        preview: r.text,
        firstTokenMs: r.firstTokenMs,
        chunks: r.chunks,
        latencyMs: r.latencyMs,
        metrics: { ...fa.metrics, citations: citations.length },
        checks: [
          check("non_empty", "Non-empty answer", r.text.trim().length > 40),
          ...fa.checks,
          check("citations", "Cites the transcript with valid timestamps", citations.length >= 1, `${citations.length} valid citations`),
          check("grounded", "Mentions anthocyanins", /آنتوسیانین|anthocyanin/i.test(r.text)),
        ],
      };
    },
  },
  {
    id: "invalid_model",
    label: "Unknown model is rejected",
    description: "A request for a model that does not exist must fail cleanly; a provider that answers anyway silently substitutes models.",
    standard: false,
    async run({ withModel, signal }) {
      const bogus = "ytl-nonexistent-model-check";
      try {
        const r = await withModel(bogus).generateText({ system: "Reply with OK.", prompt: "OK?", purpose: "test:invalid_model", maxOutputTokens: 20, signal });
        return {
          outputChars: r.text.length,
          preview: r.text,
          servedModel: r.servedModel,
          checks: [check("rejected", "Unknown model rejected", false, `answered as "${r.servedModel ?? "unknown"}": the provider substitutes models`)],
        };
      } catch (err) {
        if (!(err instanceof AiError)) throw err;
        const clean = err.code === "BAD_REQUEST" || err.code === "NOT_CONFIGURED" || err.code === "AUTH";
        return {
          outputChars: 0,
          preview: `${err.code}: ${err.message}`,
          checks: [check("rejected", "Unknown model rejected with a clear client error", clean, `${err.code}${err.status ? ` (${err.status})` : ""}`)],
        };
      }
    },
  },
  {
    id: "timeout",
    label: "Timeout handling",
    description: "A long request with a 2-second deadline must end as TIMEOUT after about 2 s, not hang.",
    standard: false,
    async run({ provider, signal }) {
      const started = Date.now();
      try {
        const r = await provider.generateText({
          system: "You write long essays.",
          prompt: "Write a 2,000-word essay on the history of paper.",
          purpose: "test:timeout",
          maxOutputTokens: 4_000,
          timeoutMs: 2_000,
          signal,
        });
        return {
          outputChars: r.text.length,
          preview: r.text.slice(0, 500),
          checks: [check("timed_out", "Ended as TIMEOUT", false, "the full answer arrived within 2 s")],
        };
      } catch (err) {
        if (!(err instanceof AiError)) throw err;
        const ms = Date.now() - started;
        return {
          outputChars: 0,
          preview: `${err.code}: ${err.message}`,
          latencyMs: ms,
          checks: [check("timed_out", "Ended as TIMEOUT within 3 s", err.code === "TIMEOUT" && ms < 3_000, `${err.code} after ${ms} ms`)],
        };
      }
    },
  },
];

function servedModelCheck(requested: string, served: string | undefined): CheckResult {
  const same = served === undefined || served === requested || served.endsWith(`/${requested}`);
  return check("served_model", "Response reports the requested model", same, served === undefined ? "no model field" : served, "info");
}

export const caseById = (id: string) => TEST_CASES.find((c) => c.id === id);
