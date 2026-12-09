import { describe, expect, it } from "vitest";
import { toProviderJsonSchema } from "@/lib/ai/json-schema";
import { overviewSchema, timelineSchema, vocabularySchema, summarySchema, takeawaysSchema } from "./analysis";

describe("analysis schemas → provider JSON Schema", () => {
  it.each([
    ["overview", overviewSchema],
    ["summary", summarySchema],
    ["takeaways", takeawaysSchema],
    ["timeline", timelineSchema],
    ["vocabulary", vocabularySchema],
  ])("%s converts to a plain object schema", (_name, schema) => {
    const json = toProviderJsonSchema(schema);
    expect(json.type).toBe("object");
    expect(json.$schema).toBeUndefined();
    expect(JSON.stringify(json)).not.toContain("$ref");
  });

  it("rejects negative timestamps and unknown categories", () => {
    const bad = vocabularySchema.safeParse({
      items: [
        {
          term: "x",
          category: "SLANG",
          meaningFa: "م",
          definitionEn: "d",
          exampleEn: "e",
          contextFa: "ک",
          difficulty: "BEGINNER",
          occurrenceMs: -1,
        },
      ],
    });
    expect(bad.success).toBe(false);
  });
});
