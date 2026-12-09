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

/** Retry only AiErrors marked retryable, with jittered exponential backoff (honours Retry-After). */
export async function withRetry<T>(fn: (attempt: number) => Promise<T>, opts: RetryOptions = {}): Promise<T> {
  const { attempts = 3, baseDelayMs = 2_000, maxDelayMs = 30_000, signal, onRetry, sleep = defaultSleep } = opts;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      const retryable = err instanceof AiError && err.retryable;
      if (!retryable || attempt === attempts || signal?.aborted) throw err;
      const backoff = Math.min(maxDelayMs, baseDelayMs * 4 ** (attempt - 1));
      const hinted = err.retryAfterSec ? err.retryAfterSec * 1000 : 0;
      const delay = Math.min(maxDelayMs, Math.max(hinted, backoff * (0.75 + Math.random() * 0.5)));
      onRetry?.(err, attempt, delay);
      await sleep(delay);
    }
  }
  throw lastErr;
}
