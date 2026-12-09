import { z } from "zod";
import { difficultySchema, vocabCategorySchema } from "@/lib/validation/analysis";

/**
 * What the model is asked to return. Timestamps are "mm:ss" or "h:mm:ss" strings copied
 * from the [mm:ss] markers in the transcript; code converts and verifies them.
 */
export const timestamp = z
  .string()
  .regex(/^(?:\d{1,2}:)?\d{1,2}:\d{2}$/)
  .describe("Timestamp copied exactly from a [mm:ss] marker in the transcript");
const fa = (what: string) => z.string().min(1).describe(`${what} — written in fluent Persian (Farsi)`);

/**
 * A list the model should keep to `max` items. The limit is stated in the schema, but extra
 * items are trimmed instead of rejected: an over-long but otherwise good answer used to fail
 * the whole analysis after the repair round-trip.
 */
const atMost = <T extends z.ZodType>(item: T, max: number, min = 0) =>
  z
    .array(item)
    .min(min)
    .describe(`At most ${max} items`)
    .transform((items) => items.slice(0, max));

export const documentAiSchema = z.object({
  overview: z.object({
    titleFa: fa("Natural Persian title for the video"),
    descriptionFa: fa("2–3 sentence description of what the video covers"),
    mainTopicFa: fa("Main topic, a short phrase"),
    objectiveFa: fa("What the viewer will understand or be able to do after watching"),
    level: difficultySchema.describe("How demanding the content is for a learner"),
    learningValue: z.object({
      score: z.number().int().min(1).max(5).describe("1 = little to learn, 5 = very valuable"),
      reasonFa: fa("One sentence explaining the score"),
    }),
  }),
  summary: z.object({
    mainIdeas: atMost(z.object({ textFa: fa("A main idea, explained in 1–3 sentences"), start: timestamp.optional() }), 10, 1),
    concepts: atMost(
      z.object({
        termEn: z.string().min(1).describe("The concept's name in English, as used in the video"),
        explanationFa: fa("Clear explanation of the concept as the video presents it"),
        start: timestamp.optional(),
      }),
      12,
    ),
    examples: atMost(z.object({ textFa: fa("A practical example given in the video"), start: timestamp.optional() }), 8),
    conclusionFa: fa("The video's final conclusion, 2–4 sentences"),
  }),
  takeaways: atMost(z.object({ textFa: fa("A concise, actionable lesson"), start: timestamp.optional() }), 10, 1),
});

export const timelineAiSchema = z.object({
  chapters: atMost(
    z.object({
      start: timestamp,
      titleEn: z.string().min(1).describe("Short English chapter title"),
      titleFa: fa("Chapter title"),
      explanationFa: fa("Explanation of what happens in this part, 2–4 sentences"),
      keyPoints: atMost(fa("Key point"), 5, 1),
    }),
    30,
    1,
  ),
});

export const vocabularyAiSchema = z.object({
  items: atMost(
    z.object({
      term: z.string().min(1).describe("English word or expression EXACTLY as it appears in the transcript"),
      category: vocabCategorySchema.describe("VOCABULARY, IDIOM, EXPRESSION (common phrase) or TECHNICAL (domain term)"),
      meaningFa: fa("Meaning in this context"),
      definitionEn: z.string().min(1).describe("Simple English definition (learner dictionary style)"),
      exampleEn: z.string().min(1).describe("A new, natural English example sentence"),
      contextFa: fa("How and why the speaker uses it in this video"),
      difficulty: difficultySchema,
      start: timestamp,
    }),
    40,
  ),
});

/** Map step for long transcripts: faithful English notes per chunk. */
export const chunkNotesAiSchema = z.object({
  points: atMost(z.object({ start: timestamp, text: z.string().min(1).describe("A faithful English note of what is said") }), 25, 1),
  chapterCandidates: atMost(z.object({ start: timestamp, titleEn: z.string().min(1).describe("Topic that starts here") }), 8),
});

export type DocumentAi = z.output<typeof documentAiSchema>;
export type TimelineAi = z.output<typeof timelineAiSchema>;
export type VocabularyAi = z.output<typeof vocabularyAiSchema>;
export type ChunkNotesAi = z.output<typeof chunkNotesAiSchema>;
