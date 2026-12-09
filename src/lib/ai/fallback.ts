import type { z } from "zod";
import { AiError, type AiErrorCode } from "./errors";
import type { AiProvider, GenerateObjectOptions, GenerateTextOptions } from "./types";

export interface ChainMember {
  /** Stable key (provider row id, or "env"); used for cooldowns. */
  key: string;
  /** Display name, used in error messages and `model`. */
  name: string;
  provider: AiProvider;
}

/** Remembers providers that just failed, so the next calls go straight to the next one. */
export class Cooldowns {
  private readonly until = new Map<string, number>();
  constructor(
    readonly ms = 60_000,
    private readonly now: () => number = Date.now,
  ) {}
  mark(key: string) {
    this.until.set(key, this.now() + this.ms);
  }
  clear(key: string) {
    this.until.delete(key);
  }
  active(key: string) {
    const t = this.until.get(key);
    return t !== undefined && t > this.now();
  }
}

/** Failures that say something about the provider (not about this one request). */
const COOL_DOWN_ON: ReadonlySet<AiErrorCode> = new Set(["RATE_LIMITED", "TIMEOUT", "UPSTREAM", "AUTH", "NOT_CONFIGURED"]);

export interface FallbackOptions {
  cooldowns?: Cooldowns;
  /** Told when a provider fails and the next one takes over. */
  onFallback?: (from: string, to: string, error: AiError) => void;
}

/**
 * Tries providers in priority order. Each provider first exhausts its own retries; any AiError
 * then hands the request to the next provider. Requests are never sent to two providers at
 * once, so a request costs at most one successful completion. A stream falls back only while
 * nothing has been shown to the user. A provider that failed for provider-level reasons
 * (rate limit, timeout, outage, bad key) is skipped for a minute while others are available.
 */
export class FallbackProvider implements AiProvider {
  readonly id = "fallback";
  private readonly used: string[] = [];
  private readonly cooldowns: Cooldowns;

  constructor(
    private readonly members: ChainMember[],
    private readonly options: FallbackOptions = {},
  ) {
    if (members.length === 0) throw new AiError("NOT_CONFIGURED", "No AI provider is configured");
    this.cooldowns = options.cooldowns ?? new Cooldowns();
  }

  /** The model(s) that actually answered so far ("name/model"), for traceability. */
  get model(): string {
    const list = this.used.length ? this.used : [label(this.members[0]!)];
    return list.join(", ");
  }

  /** Members in the order to try: cooled-down ones last (still tried if all others fail). */
  private order(): ChainMember[] {
    if (this.members.length === 1) return this.members;
    const ready = this.members.filter((m) => !this.cooldowns.active(m.key));
    const cooling = this.members.filter((m) => this.cooldowns.active(m.key));
    return [...ready, ...cooling];
  }

  private succeeded(m: ChainMember) {
    this.cooldowns.clear(m.key);
    const l = label(m);
    if (!this.used.includes(l)) this.used.push(l);
  }

  private failed(m: ChainMember, err: unknown, next: ChainMember | undefined): AiError {
    if (!(err instanceof AiError)) throw err; // bugs and caller aborts are not provider failures
    if (this.members.length > 1 && COOL_DOWN_ON.has(err.code)) this.cooldowns.mark(m.key);
    if (next) this.options.onFallback?.(m.name, next.name, err);
    return err;
  }

  private async run<R>(signal: AbortSignal | undefined, fn: (p: AiProvider) => Promise<R>): Promise<R> {
    const order = this.order();
    const errors: [ChainMember, AiError][] = [];
    for (let i = 0; i < order.length; i++) {
      const m = order[i]!;
      try {
        const result = await fn(m.provider);
        this.succeeded(m);
        return result;
      } catch (err) {
        if (signal?.aborted) throw err;
        errors.push([m, this.failed(m, err, order[i + 1])]);
      }
    }
    throw combine(errors);
  }

  generateObject<T extends z.ZodType>(opts: GenerateObjectOptions<T>) {
    return this.run(opts.signal, (p) => p.generateObject(opts));
  }

  generateText(opts: GenerateTextOptions) {
    return this.run(opts.signal, (p) => p.generateText(opts));
  }

  async *streamText(opts: GenerateTextOptions): AsyncIterable<string> {
    const order = this.order();
    const errors: [ChainMember, AiError][] = [];
    for (let i = 0; i < order.length; i++) {
      const m = order[i]!;
      let yielded = false;
      try {
        for await (const chunk of m.provider.streamText(opts)) {
          yielded = true;
          yield chunk;
        }
        this.succeeded(m);
        return;
      } catch (err) {
        if (yielded || opts.signal?.aborted) throw err;
        errors.push([m, this.failed(m, err, order[i + 1])]);
      }
    }
    throw combine(errors);
  }
}

const label = (m: ChainMember) => `${m.name}/${m.provider.model}`;

/**
 * One error for "every provider failed". Its code decides whether the job queue retries: if any
 * provider failed for a transient reason, the whole request is worth retrying later.
 */
function combine(errors: [ChainMember, AiError][]): AiError {
  if (errors.length === 1) return errors[0]![1];
  const transient = errors.find(([, e]) => e.retryable)?.[1];
  const code = (transient ?? errors[0]![1]).code;
  const message = `All ${errors.length} AI providers failed: ` + errors.map(([m, e]) => `${m.name}: ${e.code} ${e.message}`).join(" | ");
  return new AiError(code, message.slice(0, 2_000), { cause: errors.map(([, e]) => e) });
}
