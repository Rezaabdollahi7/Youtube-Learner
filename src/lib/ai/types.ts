import type { z } from "zod";

export type ChatTurn = { role: "user" | "assistant"; content: string };

export interface GenerateObjectOptions<T extends z.ZodType> {
  /** Zod schema the output must satisfy. Also sent to the provider as a JSON Schema. */
  schema: T;
  /** Short identifier for logs and provider schema names, e.g. "video_overview". */
  name: string;
  system: string;
  /** Single user prompt, or a full conversation. */
  prompt: string | ChatTurn[];
  temperature?: number;
  maxOutputTokens?: number;
  /** Overrides AI_TIMEOUT_MS for this call. */
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface GenerateTextOptions {
  system: string;
  /** Label for logs and reliability stats, e.g. "chat". */
  purpose?: string;
  prompt: string | ChatTurn[];
  temperature?: number;
  maxOutputTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export interface AiUsage {
  inputTokens?: number;
  outputTokens?: number;
}

/** One HTTP attempt, reported to `onCall` observers (reliability stats in the provider manager). */
export interface AiCallEvent {
  operation: "complete" | "stream";
  purpose?: string;
  ok: boolean;
  latencyMs: number;
  /** Streams only: time until the first text chunk. */
  firstTokenMs?: number;
  error?: { code: string; message: string };
}

export interface AiProvider {
  /** Adapter or chain identifier, e.g. "openai-compatible". */
  readonly id: string;
  /** Model actually used, stored on analyses for traceability. */
  readonly model: string;

  /** Structured output, validated with Zod. Throws AiError("INVALID_OUTPUT") if it cannot be validated. */
  generateObject<T extends z.ZodType>(
    opts: GenerateObjectOptions<T>,
  ): Promise<{ object: z.infer<T>; usage: AiUsage }>;

  /** Free text (non-streaming). */
  generateText(opts: GenerateTextOptions): Promise<{ text: string; usage: AiUsage; servedModel?: string }>;

  /** Free text streamed in chunks (chat). */
  streamText(opts: GenerateTextOptions): AsyncIterable<string>;
}
