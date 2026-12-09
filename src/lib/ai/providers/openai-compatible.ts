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
  model?: string;
  choices?: { message?: { content?: string | null; refusal?: string | null }; finish_reason?: string }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

interface StreamChunk {
  model?: string;
  choices?: { delta?: { content?: string | null; refusal?: string | null; reasoning_content?: string | null }; finish_reason?: string | null }[];
  usage?: ChatCompletion["usage"];
  /** Some gateways report failures inside an otherwise successful (200) stream. */
  error?: { message?: string; code?: string | number } | string;
}

function streamError(chunk: StreamChunk): AiError | null {
  if (!chunk.error) return null;
  const message = typeof chunk.error === "string" ? chunk.error : (chunk.error.message ?? JSON.stringify(chunk.error));
  const rateLimited = /rate|too many|429|concurren/i.test(message) || String((chunk.error as { code?: unknown }).code) === "429";
  return new AiError(rateLimited ? "RATE_LIMITED" : "UPSTREAM", `AI stream error: ${message.slice(0, 300)}`);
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
    if (!config.apiKey) throw new AiError("NOT_CONFIGURED", "API key is not set");
    if (!config.model) throw new AiError("NOT_CONFIGURED", "Model is not set");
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

  /**
   * Structured and plain completions are requested as a stream and assembled here. A long
   * non-streamed request sits silent until the model has finished, and gateways cut silent
   * connections: FreeModel answers HTTP 200 with an HTML error page after about 45 s, which made
   * every long-video analysis fail. Streaming keeps bytes flowing. An endpoint that ignores
   * `stream: true` and returns one JSON completion is handled too.
   */
  protected async complete(req: RawRequest): Promise<RawResponse> {
    const deadline = withDeadline(req.timeoutMs, req.signal);
    try {
      const res = await this.post(req, true, deadline.signal);
      const type = res.headers.get("content-type") ?? "";
      let text = "";
      let refusal = "";
      let finish: string | null | undefined;
      let usage: ChatCompletion["usage"];
      let servedModel: string | undefined;
      let events = 0;
      let reasoning = 0;
      let ended = false; // saw [DONE] or a finish_reason: the model finished, not the connection
      if (type.includes("application/json")) {
        const data = (await res.json()) as ChatCompletion;
        const choice = data.choices?.[0];
        text = choice?.message?.content ?? "";
        refusal = choice?.message?.refusal ?? "";
        finish = choice?.finish_reason;
        usage = data.usage;
        servedModel = data.model;
        ended = true;
      } else {
        assertNotHtml(type, res);
        if (!res.body) throw new AiError("UPSTREAM", "Empty stream");
        for await (const data of readSseData(res.body)) {
          if (data === "[DONE]") {
            ended = true;
            break;
          }
          const chunk = JSON.parse(data) as StreamChunk;
          const failure = streamError(chunk);
          if (failure) throw failure;
          const choice = chunk.choices?.[0];
          servedModel ??= chunk.model;
          text += choice?.delta?.content ?? "";
          reasoning += choice?.delta?.reasoning_content?.length ?? 0;
          events++;
          refusal += choice?.delta?.refusal ?? "";
          finish = choice?.finish_reason ?? finish;
          if (finish) ended = true;
          usage = chunk.usage ?? usage;
        }
      }
      // Live testing showed FreeModel dropping long streams mid-reply. Retrying the request is
      // far more likely to succeed than asking the model to "repair" half a JSON document.
      if (!ended) throw new AiError("UPSTREAM", `Stream ended before the model finished (${text.length} chars received)`);
      if (refusal) throw new AiError("BLOCKED", `Model refused: ${refusal}`);
      if (finish === "length") throw new AiError("TRUNCATED", "Output hit max_tokens");
      if (finish === "content_filter") throw new AiError("BLOCKED", "Blocked by content filter");
      if (!text) throw new AiError("UPSTREAM", `Empty completion (finish=${finish ?? "none"}, events=${events}, reasoning chars=${reasoning})`);
      return { text, servedModel, usage: { inputTokens: usage?.prompt_tokens, outputTokens: usage?.completion_tokens } };
    } catch (err) {
      throw this.scrub(normalise(deadline.toError(err)));
    }
  }

  protected async *stream(req: RawRequest): AsyncIterable<string> {
    const deadline = withDeadline(req.timeoutMs, req.signal);
    try {
      const res = await this.post(req, true, deadline.signal);
      assertNotHtml(res.headers.get("content-type") ?? "", res);
      if (!res.body) throw new AiError("UPSTREAM", "Empty stream");
      for await (const data of readSseData(res.body)) {
        if (data === "[DONE]") break;
        const parsed = JSON.parse(data) as StreamChunk;
        const failure = streamError(parsed);
        if (failure) throw failure;
        // Reasoning models may also send `delta.reasoning_content`; only the answer is yielded.
        const chunk = parsed.choices?.[0]?.delta?.content;
        if (chunk) yield chunk;
      }
    } catch (err) {
      throw this.scrub(normalise(deadline.toError(err)));
    }
  }

  /** Never let the key reach logs: some gateways echo it back in error messages. */
  private scrub(err: unknown): unknown {
    if (err instanceof AiError && this.apiKey.length >= 6 && err.message.includes(this.apiKey))
      err.message = err.message.split(this.apiKey).join("[redacted]");
    return err;
  }

  /**
   * GET {baseUrl}/models: the model ids the endpoint advertises. Used by the provider manager's
   * connectivity test; not every compatible endpoint implements it (null then).
   */
  async listModels(timeoutMs = 15_000, signal?: AbortSignal): Promise<string[] | null> {
    const deadline = withDeadline(timeoutMs, signal);
    try {
      const res = await this.fetchImpl(`${this.baseUrl}/models`, {
        headers: { authorization: `Bearer ${this.apiKey}` },
        signal: deadline.signal,
      });
      if (res.status === 404 || res.status === 405) return null;
      if (!res.ok) throw await toAiError(res);
      const body = (await res.json().catch(() => null)) as { data?: { id?: unknown }[] } | null;
      if (!Array.isArray(body?.data)) return null;
      return body.data.map((m) => m.id).filter((id): id is string => typeof id === "string");
    } catch (err) {
      throw this.scrub(normalise(deadline.toError(err)));
    }
  }
}

/** A gateway error page served with status 200 (seen from FreeModel when a request runs long). */
function assertNotHtml(contentType: string, res: Response) {
  if (!contentType.includes("text/html")) return;
  void res.body?.cancel().catch(() => {});
  throw new AiError("UPSTREAM", "AI endpoint returned an HTML page instead of a completion (gateway error)");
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
  const cause = (err as { cause?: { message?: string; code?: string } })?.cause;
  const why = cause?.code ?? cause?.message;
  return new AiError("UPSTREAM", `AI request failed: ${(err as Error)?.message ?? String(err)}${why ? ` (${why})` : ""}`, { cause: err });
}
