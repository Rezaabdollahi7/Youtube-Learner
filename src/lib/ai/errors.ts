/**
 * Provider-independent AI errors. Business logic only ever sees these codes,
 * never a provider's raw error shape.
 */
export type AiErrorCode =
  | "NOT_CONFIGURED" // missing key / model
  | "AUTH" // key rejected (401/403)
  | "BAD_REQUEST" // 400 – our request is wrong; retrying will not help
  | "RATE_LIMITED" // 429 / quota exhausted
  | "TIMEOUT" // our deadline hit
  | "UPSTREAM" // 5xx / network failure
  | "BLOCKED" // safety filter or prompt blocked
  | "TRUNCATED" // output hit max tokens
  | "INVALID_OUTPUT"; // not JSON or failed schema validation

const RETRYABLE: ReadonlySet<AiErrorCode> = new Set(["RATE_LIMITED", "TIMEOUT", "UPSTREAM"]);

export class AiError extends Error {
  readonly code: AiErrorCode;
  readonly retryable: boolean;
  readonly status?: number;
  /** Seconds the provider asked us to wait (Retry-After / RetryInfo), if any. */
  readonly retryAfterSec?: number;

  constructor(
    code: AiErrorCode,
    message: string,
    opts: { status?: number; retryAfterSec?: number; cause?: unknown } = {},
  ) {
    super(message, { cause: opts.cause });
    this.name = "AiError";
    this.code = code;
    this.retryable = RETRYABLE.has(code);
    this.status = opts.status;
    this.retryAfterSec = opts.retryAfterSec;
  }
}

export function aiErrorFromStatus(status: number, message: string, retryAfterSec?: number): AiError {
  if (status === 401 || status === 403) return new AiError("AUTH", message, { status });
  if (status === 429) return new AiError("RATE_LIMITED", message, { status, retryAfterSec });
  if (status === 408) return new AiError("TIMEOUT", message, { status });
  if (status >= 500) return new AiError("UPSTREAM", message, { status, retryAfterSec });
  return new AiError("BAD_REQUEST", message, { status });
}
