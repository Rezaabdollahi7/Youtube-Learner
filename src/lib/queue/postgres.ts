import "server-only";
import type { Job, Prisma, PrismaClient } from "@prisma/client";
import type { EnqueueOptions, JobPayloads, JobQueue, JobType } from "./types";

const DEFAULT_MAX_ATTEMPTS = 3;
/** A job whose lock was not refreshed for this long is assumed to belong to a crashed worker. */
export const STALE_LOCK_MS = 15 * 60_000;
/** How often a running job refreshes its lock (see heartbeat). */
export const HEARTBEAT_MS = 60_000;

/** Postgres-backed queue: rows in "Job", claimed with FOR UPDATE SKIP LOCKED. */
export class PostgresJobQueue implements JobQueue {
  readonly driver = "postgres";
  constructor(private readonly db: PrismaClient) {}

  async enqueue<T extends JobType>(type: T, payload: JobPayloads[T], opts: EnqueueOptions = {}) {
    await this.db.job.create({
      data: {
        type,
        payload: { ...payload, maxAttempts: opts.maxAttempts ?? DEFAULT_MAX_ATTEMPTS } as Prisma.InputJsonValue,
        runAt: new Date(Date.now() + (opts.delayMs ?? 0)),
      },
    });
  }

  /** Atomically claim the next due job, or null. Safe with many concurrent workers. */
  async claim(): Promise<Job | null> {
    const rows = await this.db.$queryRaw<Job[]>`
      UPDATE "Job" SET status = 'running', "lockedAt" = now(), attempts = attempts + 1, "updatedAt" = now()
      WHERE id = (
        SELECT id FROM "Job"
        WHERE status = 'queued' AND "runAt" <= now()
        ORDER BY "runAt" ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING *`;
    return rows[0] ?? null;
  }

  /** Refresh the lock of a running job, so a long analysis is not mistaken for a crashed one. */
  async heartbeat(id: string) {
    await this.db.job.updateMany({ where: { id, status: "running" }, data: { lockedAt: new Date() } });
  }

  async complete(id: string) {
    await this.db.job.update({ where: { id }, data: { status: "done", lockedAt: null } });
  }

  /** Re-queue with backoff if attempts remain, otherwise mark failed. Returns true if re-queued. */
  async fail(job: Job, error: string, retry: boolean): Promise<boolean> {
    const max = maxAttemptsOf(job);
    const again = retry && job.attempts < max;
    await this.db.job.update({
      where: { id: job.id },
      data: {
        status: again ? "queued" : "failed",
        lockedAt: null,
        lastError: error.slice(0, 2_000),
        runAt: again ? new Date(Date.now() + backoffMs(job.attempts)) : undefined,
      },
    });
    return again;
  }

  /** Put jobs from crashed workers back in the queue. */
  async recoverStale(): Promise<number> {
    const { count } = await this.db.job.updateMany({
      where: { status: "running", lockedAt: { lt: new Date(Date.now() - STALE_LOCK_MS) } },
      data: { status: "queued", lockedAt: null },
    });
    return count;
  }
}

export function maxAttemptsOf(job: Pick<Job, "payload">): number {
  const p = job.payload as { maxAttempts?: unknown } | null;
  return typeof p?.maxAttempts === "number" ? p.maxAttempts : DEFAULT_MAX_ATTEMPTS;
}

/** 10 s, 40 s, 160 s … capped at 10 min. */
export function backoffMs(attempt: number): number {
  return Math.min(10 * 60_000, 10_000 * 4 ** Math.max(0, attempt - 1));
}
