import { AiError } from "./errors";

/**
 * Combine a caller's AbortSignal with a deadline. Returns a signal and a function that
 * tells whether an abort came from our deadline (→ TIMEOUT) rather than the caller.
 */
export function withDeadline(timeoutMs: number, outer?: AbortSignal) {
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = outer ? AbortSignal.any([outer, timeoutSignal]) : timeoutSignal;
  return {
    signal,
    toError(err: unknown): unknown {
      if (timeoutSignal.aborted) {
        return new AiError("TIMEOUT", `AI request exceeded ${timeoutMs} ms`, { cause: err });
      }
      return err;
    },
  };
}

export function isAbortError(err: unknown): boolean {
  return err instanceof Error && (err.name === "AbortError" || err.name === "TimeoutError");
}
