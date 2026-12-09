import type { z } from "zod";
import { AiError } from "./errors";
import {
  describeIssues,
  extractJson,
  toProviderJsonSchema,
} from "./json-schema";
import { Semaphore } from "./limit";
import {
  DEFAULT_ATTEMPTS,
  retryDelayMs,
  withRetry,
  type RetryOptions,
} from "./retry";
import type {
  AiCallEvent,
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
  /** Label for observers: the structured call's name, "chat", … */
  purpose?: string;
  timeoutMs: number;
  signal?: AbortSignal;
}

export interface RawResponse {
  text: string;
  usage: AiUsage;
  /** The `model` the endpoint says answered, when it reports one. */
  servedModel?: string;
}

export interface BaseProviderOptions {
  timeoutMs: number;
  retry?: Omit<RetryOptions, "signal">;
  /**
   * Requests in flight at once from this process (default: unlimited). Some endpoints cap
   * concurrent requests per account (FreeModel: 3), and a long-video analysis issues several.
   */
  maxConcurrent?: number;
  /** Told about every HTTP attempt (including retried ones). Must not throw. */
  onCall?: (event: AiCallEvent) => void;
}

const MAX_REPAIR_ROUNDS = 2;
/** Ceiling for the one retry of a structured reply that hit its token limit. */
const MAX_RETRY_OUTPUT_TOKENS = 16_000;

const toMessages = (prompt: string | ChatTurn[]): ChatTurn[] =>
  typeof prompt === "string" ? [{ role: "user", content: prompt }] : prompt;

/**
 * Shared behaviour for every adapter: retries, structured-output validation with one
 * repair round-trip, and usage accounting. Adapters only translate the wire format.
 */
export abstract class BaseAiProvider implements AiProvider {
  abstract readonly id: string;
  abstract readonly model: string;

  private readonly slots: Semaphore;

  protected constructor(protected readonly options: BaseProviderOptions) {
    this.slots = new Semaphore(
      options.maxConcurrent ?? Number.POSITIVE_INFINITY,
    );
  }

  protected abstract complete(req: RawRequest): Promise<RawResponse>;
  protected abstract stream(req: RawRequest): AsyncIterable<string>;

  private call(req: RawRequest): Promise<RawResponse> {
    // A slot is held per attempt, not while waiting to retry.
    return withRetry(
      () =>
        this.slots.run(async () => {
          const started = Date.now();
          try {
            const res = await this.complete(req);
            this.observe({ operation: "complete", purpose: req.purpose, ok: true, latencyMs: Date.now() - started });
            return res;
          } catch (err) {
            this.observe({ operation: "complete", purpose: req.purpose, ok: false, latencyMs: Date.now() - started, error: describe(err) });
            throw err;
          }
        }),
      { ...this.options.retry, signal: req.signal },
    );
  }

  private observe(event: AiCallEvent) {
    try {
      this.options.onCall?.(event);
    } catch {
      /* observers never break a request */
    }
  }

  /**
   * A structured reply that hits the token limit is retried once with twice the budget: models
   * that reason before answering spend part of `max_tokens` on reasoning the caller never sees.
   * Errors name the call, so logs say which part of an analysis failed.
   */
  private async callStructured(
    req: RawRequest,
    name: string,
  ): Promise<RawResponse> {
    try {
      try {
        return await this.call(req);
      } catch (err) {
        if (
          !(
            err instanceof AiError &&
            err.code === "TRUNCATED" &&
            req.maxOutputTokens
          )
        )
          throw err;
        return await this.call({
          ...req,
          maxOutputTokens: Math.min(
            req.maxOutputTokens * 2,
            MAX_RETRY_OUTPUT_TOKENS,
          ),
        });
      }
    } catch (err) {
      if (err instanceof AiError && !err.message.startsWith(`"${name}"`))
        err.message = `"${name}": ${err.message}`;
      throw err;
    }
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
      jsonSchema: {
        name: opts.name,
        schema: toProviderJsonSchema(opts.schema),
      },
      purpose: opts.name,
      timeoutMs: opts.timeoutMs ?? this.options.timeoutMs,
      signal: opts.signal,
    };

    let reply = await this.callStructured(base, opts.name);
    let usage = reply.usage;
    let result = parseAgainst(opts.schema, reply.text);
    // Repair round-trips: show the model its output and what was wrong with it. Two rounds,
    // because some endpoints occasionally cut a reply short while reporting a normal finish;
    // a single bad reply should not fail a multi-minute analysis.
    for (let round = 1; !result.ok && round <= MAX_REPAIR_ROUNDS; round++) {
      reply = await this.callStructured(
        {
          ...base,
          messages: [
            ...messages,
            { role: "assistant", content: reply.text },
            {
              role: "user",
              content:
                `Your previous reply did not match the required JSON schema "${opts.name}".\n` +
                `Problems:\n${result.problem}\n\n` +
                "Reply again with ONLY the complete, corrected JSON. Keep all correct content; do not add information " +
                "that is not supported by the input.",
            },
          ],
        },
        opts.name,
      );
      usage = sumUsage(usage, reply.usage);
      result = parseAgainst(opts.schema, reply.text);
    }
    if (result.ok) return { object: result.value, usage };

    throw new AiError(
      "INVALID_OUTPUT",
      `${this.id}: output for "${opts.name}" failed validation after ${MAX_REPAIR_ROUNDS} repairs:\n${result.problem}`,
    );
  }

  async generateText(
    opts: GenerateTextOptions,
  ): Promise<{ text: string; usage: AiUsage; servedModel?: string }> {
    const res = await this.call({
      system: opts.system,
      purpose: opts.purpose,
      messages: toMessages(opts.prompt),
      temperature: opts.temperature,
      maxOutputTokens: opts.maxOutputTokens,
      timeoutMs: opts.timeoutMs ?? this.options.timeoutMs,
      signal: opts.signal,
    });
    return { text: res.text, usage: res.usage, servedModel: res.servedModel };
  }

  /**
   * Streams are retried only while nothing has been yielded yet (rate limit or network error at
   * the start); once text has reached the caller, an error ends the stream.
   */
  async *streamText(opts: GenerateTextOptions): AsyncIterable<string> {
    const req: RawRequest = {
      system: opts.system,
      purpose: opts.purpose,
      messages: toMessages(opts.prompt),
      temperature: opts.temperature,
      maxOutputTokens: opts.maxOutputTokens,
      timeoutMs: opts.timeoutMs ?? this.options.timeoutMs,
      signal: opts.signal,
    };
    const {
      attempts = DEFAULT_ATTEMPTS,
      sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
    } = this.options.retry ?? {};
    for (let attempt = 1; ; attempt++) {
      let yielded = false;
      const release = await this.slots.acquire();
      const started = Date.now();
      let firstTokenMs: number | undefined;
      let completed = false;
      try {
        for await (const chunk of this.stream(req)) {
          if (!yielded) firstTokenMs = Date.now() - started;
          yielded = true;
          yield chunk;
        }
        completed = true;
        this.observe({ operation: "stream", purpose: req.purpose, ok: true, latencyMs: Date.now() - started, firstTokenMs });
        return;
      } catch (err) {
        completed = true;
        this.observe({ operation: "stream", purpose: req.purpose, ok: false, latencyMs: Date.now() - started, firstTokenMs, error: describe(err) });
        if (
          yielded ||
          !(err instanceof AiError && err.retryable) ||
          attempt >= attempts ||
          req.signal?.aborted
        )
          throw err;
        release();
        await sleep(retryDelayMs(err, attempt, this.options.retry));
      } finally {
        // The consumer stopped reading early (e.g. the browser closed the chat): not a failure.
        if (!completed) this.observe({ operation: "stream", purpose: req.purpose, ok: true, latencyMs: Date.now() - started, firstTokenMs });
        release();
      }
    }
  }
}

function describe(err: unknown): { code: string; message: string } {
  if (err instanceof AiError) return { code: err.code, message: err.message };
  if ((err as Error)?.name === "AbortError") return { code: "ABORTED", message: "Request aborted" };
  return { code: "UNKNOWN", message: String((err as Error)?.message ?? err) };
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
  return result.success
    ? { ok: true, value: result.data }
    : { ok: false, problem: describeIssues(result.error) };
}

function sumUsage(a: AiUsage, b: AiUsage): AiUsage {
  const add = (x?: number, y?: number) =>
    x === undefined && y === undefined ? undefined : (x ?? 0) + (y ?? 0);
  return {
    inputTokens: add(a.inputTokens, b.inputTokens),
    outputTokens: add(a.outputTokens, b.outputTokens),
  };
}
