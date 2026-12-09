import { z } from "zod";

/**
 * Structured AI outputs for the analysis pipeline (Phase 3) and chat (Phase 4).
 * The same schema is sent to the provider as a JSON Schema AND used to validate the
 * reply before anything is saved. Timestamps are integer milliseconds from video start.
 */
const ms = z.number().int().min(0).describe("Milliseconds from the start of the video, copied from a [mm:ss] marker");
const fa = (what: string) => z.string().min(1).describe(`${what} — in Persian (Farsi)`);

export const difficultySchema = z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]);
export const vocabCategorySchema = z.enum(["VOCABULARY", "IDIOM", "EXPRESSION", "TECHNICAL"]);

export const overviewSchema = z.object({
  titleFa: fa("Natural Persian title for the video"),
  descriptionFa: fa("2–3 sentence description"),
  mainTopicFa: fa("Main topic"),
  objectiveFa: fa("What the viewer will be able to do after watching"),
  level: difficultySchema.describe("Difficulty of the content for a learner"),
  learningValue: z.object({
    score: z.number().int().min(1).max(5),
    reasonFa: fa("Why this score"),
  }),
});

export const summarySchema = z.object({
  mainIdeas: z.array(z.object({ textFa: fa("Main idea"), startMs: ms.optional() })).min(1),
  concepts: z.array(
    z.object({ termEn: z.string().min(1), explanationFa: fa("Explanation of the concept"), startMs: ms.optional() }),
  ),
  examples: z.array(z.object({ textFa: fa("A practical example given in the video"), startMs: ms.optional() })),
  conclusionFa: fa("Final conclusion of the video"),
});

export const takeawaysSchema = z.object({
  takeaways: z
    .array(z.object({ textFa: fa("Concise, actionable takeaway"), startMs: ms.optional() }))
    .min(1)
    .max(12),
});

export const chapterSchema = z.object({
  startMs: ms,
  titleEn: z.string().min(1),
  titleFa: fa("Chapter title"),
  explanationFa: fa("Detailed explanation of what happens in this part"),
  keyPoints: z.array(fa("Key point")).min(1).max(6),
});
export const timelineSchema = z.object({ chapters: z.array(chapterSchema).min(1) });

export const vocabularyItemSchema = z.object({
  term: z.string().min(1).describe("English word or expression exactly as used in the transcript"),
  category: vocabCategorySchema,
  meaningFa: fa("Meaning"),
  definitionEn: z.string().min(1).describe("Simple English definition"),
  exampleEn: z.string().min(1).describe("Example sentence in English"),
  contextFa: fa("How it is used in this video"),
  difficulty: difficultySchema,
  occurrenceMs: ms,
});
export const vocabularySchema = z.object({ items: z.array(vocabularyItemSchema).max(60) });

export type Overview = z.infer<typeof overviewSchema>;
export type Summary = z.infer<typeof summarySchema>;
export type Takeaways = z.infer<typeof takeawaysSchema>;
export type Chapter = z.infer<typeof chapterSchema>;
export type VocabularyItemOutput = z.infer<typeof vocabularyItemSchema>;
