import { z } from "zod";

/**
 * Convert a Zod schema to a plain JSON Schema object suitable for provider
 * structured-output features. `$schema` is removed because some providers reject it.
 * The input side is described (io: "input"): what the model must send, before any transform.
 */
export function toProviderJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema, { target: "draft-2020-12", unrepresentable: "any", io: "input" }) as Record<
    string,
    unknown
  >;
  delete json.$schema;
  return json;
}

/** Extract the first JSON value from a model response (tolerates ```json fences). */
export function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  const body = fenced?.[1] ?? trimmed;
  return JSON.parse(body);
}

/** Compact, model-readable description of Zod issues, used in the repair round-trip. */
export function describeIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 20)
    .map((i) => `- at "${i.path.join(".") || "(root)"}": ${i.message}`)
    .join("\n");
}
