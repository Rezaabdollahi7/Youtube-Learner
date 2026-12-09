import { AiError, aiErrorFromStatus } from "../errors";
import { BaseAiProvider, type BaseProviderOptions, type RawRequest, type RawResponse } from "../base-provider";
import { readSseData } from "../sse";
import { isAbortError, withDeadline } from "../timeout";

/**
 * Adapter for any OpenAI-compatible Chat Completions endpoint (OpenAI, OpenRouter,
 * Groq, Together, vLLM, Ollama, …). Not the default for the MVP; it exists so the
 * provider can be switched with configuration only.
 */
export interface OpenAICompatibleConfig extends BaseProviderOptions {
  apiKey: string;
  model: string;
  baseUrl: string;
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

  constructor(config: OpenAICompatibleConfig) {
    super(config);
    if (!config.apiKey) throw new AiError("NOT_CONFIGURED", "OPENAI_API_KEY is not set");
    if (!config.model) throw new AiError("NOT_CONFIGURED", "OPENAI_MODEL is not set");
    this.apiKey = config.apiKey;
    this.model = config.model;
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.fetchImpl = config.fetch ?? fetch;
  }

  private async post(req: RawRequest, stream: boolean, signal: AbortSignal) {
    const res = await this.fetchImpl(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${this.apiKey}` },
      signal,
      body: JSON.stringify({
        model: this.model,
        stream,
        messages: [{ role: "system", content: req.system }, ...req.messages],
        ...(req.temperature !== undefined && { temperature: req.temperature }),
        ...(req.maxOutputTokens !== undefined && { max_tokens: req.maxOutputTokens }),
        ...(req.jsonSchema && {
          response_format: {
            type: "json_schema",
            json_schema: { name: req.jsonSchema.name, schema: req.jsonSchema.schema },
          },
        }),
      }),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const retryAfter = Number(res.headers.get("retry-after"));
      throw aiErrorFromStatus(
        res.status,
        `OpenAI-compatible ${res.status}: ${text.slice(0, 500)}`,
        Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : undefined,
      );
    }
    return res;
  }

  protected async complete(req: RawRequest): Promise<RawResponse> {
    const deadline = withDeadline(req.timeoutMs, req.signal);
    try {
      const data = (await (await this.post(req, false, deadline.signal)).json()) as ChatCompletion;
      const choice = data.choices?.[0];
      if (choice?.message?.refusal) throw new AiError("BLOCKED", choice.message.refusal);
      if (choice?.finish_reason === "length") throw new AiError("TRUNCATED", "Output hit max_tokens");
      if (choice?.finish_reason === "content_filter") throw new AiError("BLOCKED", "Content filter");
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
        const parsed = JSON.parse(data) as { choices?: { delta?: { content?: string } }[] };
        const chunk = parsed.choices?.[0]?.delta?.content;
        if (chunk) yield chunk;
      }
    } catch (err) {
      throw normalise(deadline.toError(err));
    }
  }
}

function normalise(err: unknown): unknown {
  if (err instanceof AiError || isAbortError(err)) return err;
  return new AiError("UPSTREAM", `Request failed: ${(err as Error)?.message ?? String(err)}`, { cause: err });
}
