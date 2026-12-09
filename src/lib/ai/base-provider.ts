import type { z } from "zod";
import { AiError } from "./errors";
import { describeIssues, extractJson, toProviderJsonSchema } from "./json-schema";
import { withRetry, type RetryOptions } from "./retry";
import type {
  AiProvider,
  AiUsage,
  ChatTurn,
  GenerateObjectOptions,
  GenerateTextOptions,
} from "./types";

/** What an adapter has to implement: one raw completion call and one raw stream. */
export interface RawRequest {
  system: string;
  messages: ChatTurn[];
  temperature?: number;
  maxOutputTokens?: number;
  /** When set, ask the provider for JSON matching this schema. */
  jsonSchema?: { name: string; schema: Record<string, unknown> };
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface RawResponse {
  text: string;
  usage: AiUsage;
}

export interface BaseProviderOptions {
  timeoutMs: number;
  retry?: Omit<RetryOptions, "signal">;
}

const toMessages = (prompt: string | ChatTurn[]): ChatTurn[] =>
  typeof prompt === "string" ? [{ role: "user", content: prompt }] : prompt;

/**
 * Shared behaviour for every adapter: retries, structured-output validation with one
 * repair round-trip, and usage accounting. Adapters only translate the wire format.
 */
export abstract class BaseAiProvider implements AiProvider {
  abstract readonly id: string;
  abstract readonly model: string;

  protected constructor(protected readonly options: BaseProviderOptions) {}

  protected abstract complete(req: RawRequest): Promise<RawResponse>;
  protected abstract stream(req: RawRequest): AsyncIterable<string>;

  private call(req: RawRequest): Promise<RawResponse> {
    return withRetry(() => this.complete(req), { ...this.options.retry, signal: req.signal });
  }

  async generateObject<T extends z.ZodType>(
    opts: GenerateObjectOptions<T>,
  ): Promise<{ object: z.infer<T>; usage: AiUsage }> {
    const messages = toMessages(opts.prompt);
    const base: RawRequest = {
      system: opts.system,
      messages,
      temperature: opts.temperature ?? 0.2,
      maxOutputTokens: opts.maxOutputTokens,
      jsonSchema: { name: opts.name, schema: toProviderJsonSchema(opts.schema) },
      timeoutMs: opts.timeoutMs ?? this.options.timeoutMs,
      signal: opts.signal,
    };

    const first = await this.call(base);
    const firstTry = parseAgainst(opts.schema, first.text);
    if (firstTry.ok) return { object: firstTry.value, usage: first.usage };

    // One repair round-trip: show the model its output and what was wrong with it.
    const repair = await this.call({
      ...base,
      messages: [
        ...messages,
        { role: "assistant", content: first.text },
        {
          role: "user",
          content:
            `Your previous reply did not match the required JSON schema "${opts.name}".\n` +
            `Problems:\n${firstTry.problem}\n\n` +
            "Reply again with ONLY the corrected JSON. Keep all correct content; do not add information " +
            "that is not supported by the input.",
        },
      ],
    });
    const second = parseAgainst(opts.schema, repair.text);
    if (second.ok) return { object: second.value, usage: sumUsage(first.usage, repair.usage) };

    throw new AiError(
      "INVALID_OUTPUT",
      `${this.id}: output for "${opts.name}" failed validation after repair:\n${second.problem}`,
    );
  }

  async generateText(opts: GenerateTextOptions): Promise<{ text: string; usage: AiUsage }> {
    const res = await this.call({
      system: opts.system,
      messages: toMessages(opts.prompt),
      temperature: opts.temperature,
      maxOutputTokens: opts.maxOutputTokens,
      timeoutMs: opts.timeoutMs ?? this.options.timeoutMs,
      signal: opts.signal,
    });
    return { text: res.text, usage: res.usage };
  }

  streamText(opts: GenerateTextOptions): AsyncIterable<string> {
    // Streams are not retried mid-way: partial output has already reached the user.
    return this.stream({
      system: opts.system,
      messages: toMessages(opts.prompt),
      temperature: opts.temperature,
      maxOutputTokens: opts.maxOutputTokens,
      timeoutMs: opts.timeoutMs ?? this.options.timeoutMs,
      signal: opts.signal,
    });
  }
}

function parseAgainst<T extends z.ZodType>(
  schema: T,
  text: string,
): { ok: true; value: z.infer<T> } | { ok: false; problem: string } {
  let data: unknown;
  try {
    data = extractJson(text);
  } catch {
    return { ok: false, problem: "- the reply was not valid JSON" };
  }
  const result = schema.safeParse(data);
  return result.success ? { ok: true, value: result.data } : { ok: false, problem: describeIssues(result.error) };
}

function sumUsage(a: AiUsage, b: AiUsage): AiUsage {
  const add = (x?: number, y?: number) => (x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0));
  return { inputTokens: add(a.inputTokens, b.inputTokens), outputTokens: add(a.outputTokens, b.outputTokens) };
}
