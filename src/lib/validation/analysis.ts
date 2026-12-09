import { z } from "zod";

/**
 * Stored analysis shapes (VideoAnalysis JSON columns, VideoChapter, VocabularyItem).
 * Times are integer milliseconds from the start of the video. The AI never produces these
 * directly: it writes mm:ss strings (services/analysis/ai-schemas.ts) that code converts and
 * checks against the transcript before anything is saved.
 */
const ms = z.number().int().min(0);

export const difficultySchema = z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED"]);
export const vocabCategorySchema = z.enum(["VOCABULARY", "IDIOM", "EXPRESSION", "TECHNICAL"]);

export const overviewSchema = z.object({
  titleFa: z.string().min(1),
  descriptionFa: z.string().min(1),
  mainTopicFa: z.string().min(1),
  objectiveFa: z.string().min(1),
  level: difficultySchema,
  learningValue: z.object({ score: z.number().int().min(1).max(5), reasonFa: z.string().min(1) }),
});

const timedText = z.object({ textFa: z.string().min(1), startMs: ms.optional() });

export const summarySchema = z.object({
  mainIdeas: z.array(timedText).min(1),
  concepts: z.array(z.object({ termEn: z.string().min(1), explanationFa: z.string().min(1), startMs: ms.optional() })),
  examples: z.array(timedText),
  conclusionFa: z.string().min(1),
});

export const takeawaysSchema = z.array(timedText).min(1);

export const chapterSchema = z.object({
  startMs: ms,
  endMs: ms,
  titleEn: z.string().min(1),
  titleFa: z.string().min(1),
  explanationFa: z.string().min(1),
  keyPoints: z.array(z.string().min(1)).min(1),
});

export const vocabularyItemSchema = z.object({
  term: z.string().min(1),
  category: vocabCategorySchema,
  meaningFa: z.string().min(1),
  definitionEn: z.string().min(1),
  exampleEn: z.string().min(1),
  contextFa: z.string().min(1),
  difficulty: difficultySchema,
  occurrenceMs: ms,
});

export type Overview = z.infer<typeof overviewSchema>;
export type Summary = z.infer<typeof summarySchema>;
export type Takeaway = z.infer<typeof timedText>;
export type Chapter = z.infer<typeof chapterSchema>;
export type VocabularyItemData = z.infer<typeof vocabularyItemSchema>;
