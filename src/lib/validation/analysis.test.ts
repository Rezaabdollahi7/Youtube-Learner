import { describe, expect, it } from "vitest";
import { toProviderJsonSchema } from "@/lib/ai/json-schema";
import { chunkNotesAiSchema, documentAiSchema, timelineAiSchema, vocabularyAiSchema } from "@/services/analysis/ai-schemas";
import { vocabularyItemSchema } from "./analysis";

describe("AI output schemas → provider JSON Schema", () => {
  it.each([
    ["document", documentAiSchema],
    ["timeline", timelineAiSchema],
    ["vocabulary", vocabularyAiSchema],
    ["chunk notes", chunkNotesAiSchema],
  ])("%s converts to a plain object schema without $ref", (_name, schema) => {
    const json = toProviderJsonSchema(schema);
    expect(json.type).toBe("object");
    expect(json.$schema).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain("$ref");
  });

  it("only accepts mm:ss / h:mm:ss timestamps from the model", () => {
    const item = (start: string) => ({ start, titleEn: "t", titleFa: "ت", explanationFa: "ت", keyPoints: ["ن"] });
    expect(timelineAiSchema.safeParse({ chapters: [item("12:34")] }).success).toBe(true);
    expect(timelineAiSchema.safeParse({ chapters: [item("1:02:03")] }).success).toBe(true);
    expect(timelineAiSchema.safeParse({ chapters: [item("754000")] }).success).toBe(false);
  });
});

describe("stored schemas", () => {
  it("reject negative times and unknown categories", () => {
    const bad = vocabularyItemSchema.safeParse({
      term: "x",
      category: "SLANG",
      meaningFa: "م",
      definitionEn: "d",
      exampleEn: "e",
      contextFa: "ک",
      difficulty: "BEGINNER",
      occurrenceMs: -1,
    });
    expect(bad.success).toBe(false);
  });
});
