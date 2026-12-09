export type JobType = "analyze-video";

export interface JobPayloads {
  "analyze-video": { videoId: string };
}

export interface EnqueueOptions {
  /** Delay before the job may run. */
  delayMs?: number;
  /** Max automatic attempts for transient failures. Default 3. */
  maxAttempts?: number;
}

/**
 * Queue abstraction. MVP drivers: Postgres (separate worker process) and inline (dev).
 * A BullMQ/Redis driver can implement the same interface later.
 */
export interface JobQueue {
  readonly driver: string;
  enqueue<T extends JobType>(type: T, payload: JobPayloads[T], opts?: EnqueueOptions): Promise<void>;
}

export type JobHandler<T extends JobType> = (payload: JobPayloads[T], ctx: { attempt: number; maxAttempts: number }) => Promise<void>;

/** Thrown by handlers for failures worth retrying automatically (network, 5xx, rate limits). */
export class TransientJobError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "TransientJobError";
  }
}
