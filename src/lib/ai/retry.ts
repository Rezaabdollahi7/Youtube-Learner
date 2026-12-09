import { AiError } from "./errors";

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  signal?: AbortSignal;
  onRetry?: (err: AiError, attempt: number, delayMs: number) => void;
  /** Injected in tests. */
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * 4 attempts, ~3 s → 12 s → 30 s apart (about 45 s in all). Free endpoints such as FreeModel
 * sometimes answer "the model returned no answer, please retry" several times in a row.
 */
export const DEFAULT_ATTEMPTS = 4;

/** Jittered exponential backoff after a failed attempt, honouring Retry-After. */
export function retryDelayMs(err: AiError, attempt: number, opts: Pick<RetryOptions, "baseDelayMs" | "maxDelayMs"> = {}): number {
  const { baseDelayMs = 3_000, maxDelayMs = 30_000 } = opts;
  const backoff = Math.min(maxDelayMs, baseDelayMs * 4 ** (attempt - 1));
  const hinted = err.retryAfterSec ? err.retryAfterSec * 1000 : 0;
  return Math.min(maxDelayMs, Math.max(hinted, backoff * (0.75 + Math.random() * 0.5)));
}

/** Retry only AiErrors marked retryable, with jittered exponential backoff (honours Retry-After). */
export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { attempts = DEFAULT_ATTEMPTS, signal, onRetry, sleep = defaultSleep } = opts;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      const retryable = err instanceof AiError && err.retryable;
      if (!retryable || attempt === attempts || signal?.aborted) throw err;
      const delay = retryDelayMs(err, attempt, opts);
      onRetry?.(err, attempt, delay);
      await sleep(delay);
    }
  }
  throw lastErr;
}
