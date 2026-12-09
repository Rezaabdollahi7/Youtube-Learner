import { AiError, aiErrorFromStatus } from "../errors";
import { BaseAiProvider, type BaseProviderOptions, type RawRequest, type RawResponse } from "../base-provider";
import { readSseData } from "../sse";
import { isAbortError, withDeadline } from "../timeout";

/**
 * Adapter for any OpenAI-compatible Chat Completions endpoint: FreeModel (the MVP default,
 * serving DeepSeek), OpenAI, OpenRouter, Groq, Together, vLLM, Ollama, …
 *
 * Structured output:
 *  - "json_schema": the schema is sent as `response_format.json_schema` (native).
 *  - "json_object": JSON mode only.
 * In both modes the schema is also written into the system prompt, because some endpoints
 * accept json_schema without enforcing it.
 * If an endpoint rejects json_schema with a 400 that mentions response_format, the adapter
 * falls back to json_object for the rest of the process. Either way the reply is validated
 * with Zod by BaseAiProvider.
 */
export type StructuredOutputMode = "json_schema" | "json_object";

export interface OpenAICompatibleConfig extends BaseProviderOptions {
  apiKey: string;
  model: string;
  baseUrl: string;
  structuredOutput?: StructuredOutputMode;
  fetch?: typeof fetch;
}

interface ChatCompletion {
  choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class OpenAICompatibleProvider extends BaseAiProvider {
  readonly id = "openai-compatible";
  readonly model: string;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: typeof fetch;
  private structuredOutput: StructuredOutputMode;

  constructor(config: OpenAICompatibleConfig) {
    super(config);
    if (!config.apiKey) throw new AiError("NOT_CONFIGURED", "AI_API_KEY is not set");
    if (!config.model) throw new AiError("NOT_CONFIGURED", "AI_MODEL is not set");
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.structuredOutput = config.structuredOutput ?? "json_schema";
    this.fetchImpl = config.fetch ?? fetch;
  }

  private buildBody(req: RawRequest, stream: boolean, mode: StructuredOutputMode) {
    let system = req.system;
    let responseFormat: Record<string, unknown> | undefined;
    if (req.jsonSchema) {
      responseFormat =
        mode === "json_schema"
          ? { type: "json_schema", json_schema: { name: req.jsonSchema.name, schema: req.jsonSchema.schema } }
          : { type: "json_object" };
      // Always state the schema in the prompt too: some compatible endpoints accept
      // response_format.json_schema but do not enforce it (observed with FreeModel).
      system +=
        "\n\nReply with a single JSON object only (no markdown, no commentary) that conforms to this JSON Schema. " +
        "Use exactly these property names:\n" +
        JSON.stringify(req.jsonSchema.schema);
    }
    return {
      model: this.model,
      stream,
      messages: [{ role: "system", content: system }, ...req.messages],
      ...(req.temperature !== undefined && { temperature: req.temperature }),
      ...(req.maxOutputTokens !== undefined && { max_tokens: req.maxOutputTokens }),
      ...(responseFormat && { response_format: responseFormat }),
    };
  }

  private async post(req: RawRequest, stream: boolean, signal: AbortSignal): Promise<Response> {
    const send = (mode: StructuredOutputMode) =>
      this.fetchImpl(`${this.baseUrl}/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
        signal,
        body: JSON.stringify(this.buildBody(req, stream, mode)),
      });

    let res = await send(this.structuredOutput);
    if (!res.ok && res.status === 400 && req.jsonSchema && this.structuredOutput === "json_schema") {
      const text = await res.clone().text().catch(() => "");
      if (/response_format|json_schema/i.test(text)) {
        this.structuredOutput = "json_object"; // remember for later calls
        res = await send("json_object");
      }
    }
    if (!res.ok) throw await toAiError(res);
    return res;
  }

  protected async complete(req: RawRequest): Promise<RawResponse> {
    const deadline = withDeadline(req.timeoutMs, req.signal);
    try {
      const data = (await (await this.post(req, false, deadline.signal)).json()) as ChatCompletion;
      const choice = data.choices?.[0];
      if (choice?.message?.refusal) throw new AiError("BLOCKED", `Model refused: ${choice.message.refusal}`);
      if (choice?.finish_reason === "length") throw new AiError("TRUNCATED", "Output hit max_tokens");
      if (choice?.finish_reason === "content_filter") throw new AiError("BLOCKED", "Blocked by content filter");
      const text = choice?.message?.content ?? "";
      if (!text) throw new AiError("UPSTREAM", "Empty completion");
      return {
        text,
        usage: { inputTokens: data.usage?.prompt_tokens, outputTokens: data.usage?.completion_tokens },
      };
    } catch (err) {
      throw normalise(deadline.toError(err));
    }
  }

  protected async *stream(req: RawRequest): AsyncIterable<string> {
    const deadline = withDeadline(req.timeoutMs, req.signal);
    try {
      const res = await this.post(req, true, deadline.signal);
      if (!res.body) throw new AiError("UPSTREAM", "Empty stream");
      for await (const data of readSseData(res.body)) {
        if (data === "[DONE]") break;
        const parsed = JSON.parse(data) as { choices?: { delta?: { content?: string | null } }[] };
        // Reasoning models may also send `delta.reasoning_content`; only the answer is yielded.
        const chunk = parsed.choices?.[0]?.delta?.content;
        if (chunk) yield chunk;
      }
    } catch (err) {
      throw normalise(deadline.toError(err));
    }
  }
}

async function toAiError(res: Response): Promise<AiError> {
  const text = await res.text().catch(() => "");
  let message = text.slice(0, 500);
  try {
    const body = JSON.parse(text) as { error?: { message?: string } | string };
    message = typeof body.error === "string" ? body.error : (body.error?.message ?? message);
  } catch {
    /* non-JSON body */
  }
  const retryAfter = Number(res.headers.get("retry-after"));
  return aiErrorFromStatus(
    res.status,
    `AI endpoint ${res.status}: ${message}`,
    Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
  );
}

function normalise(err: unknown): unknown {
  if (err instanceof AiError || isAbortError(err)) return err;
  if (err instanceof SyntaxError) return new AiError("UPSTREAM", "AI endpoint returned malformed JSON", { cause: err });
  return new AiError("UPSTREAM", `AI request failed: ${(err as Error)?.message ?? String(err)}`, { cause: err });
}
