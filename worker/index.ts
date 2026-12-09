/**
 * Job worker for the Postgres queue.
 *   npm run worker          (or `npm run dev:all` to run it next to `next dev`)
 * Claims jobs with FOR UPDATE SKIP LOCKED, so several workers can run safely.
 */
import { existsSync } from "node:fs";
if (existsSync(".env")) process.loadEnvFile(".env");

const { prisma } = await import("../src/lib/db/prisma");
const { PostgresJobQueue, maxAttemptsOf, HEARTBEAT_MS } = await import("../src/lib/queue/postgres");
const { TransientJobError } = await import("../src/lib/queue/types");
const { runJob } = await import("../src/services/jobs");
type JobType = import("../src/lib/queue/types").JobType;

// One analysis at a time by default: a long video already uses several AI requests in parallel
// (capped by AI_MAX_CONCURRENCY), and providers such as FreeModel limit concurrent requests per account.
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY) || 1;
const IDLE_POLL_MS = 1_000;

const queue = new PostgresJobQueue(prisma);
let stopping = false;
const log = (msg: string) => console.log(`[worker] ${new Date().toISOString()} ${msg}`);

async function loop(slot: number) {
  while (!stopping) {
    const job = await queue.claim().catch((err: unknown) => {
      log(`claim failed: ${String(err)}`);
      return null;
    });
    if (!job) {
      await new Promise((r) => setTimeout(r, IDLE_POLL_MS));
      continue;
    }
    const started = Date.now();
    const maxAttempts = maxAttemptsOf(job);
    log(`#${slot} start ${job.type} ${job.id} (attempt ${job.attempts}/${maxAttempts})`);
    const heartbeat = setInterval(() => void queue.heartbeat(job.id).catch(() => {}), HEARTBEAT_MS);
    try {
      await runJob(job.type as JobType, job.payload as never, { attempt: job.attempts, maxAttempts });
      await queue.complete(job.id);
      log(`#${slot} done ${job.id} in ${Date.now() - started} ms`);
    } catch (err) {
      // If the DB itself is down, the job stays "running" and recoverStale() re-queues it later.
      const requeued = await queue
        .fail(job, String((err as Error)?.stack ?? err), err instanceof TransientJobError)
        .catch((dbErr: unknown) => log(`#${slot} could not record failure of ${job.id}: ${String(dbErr)}`));
      log(`#${slot} ${requeued ? "retry later" : "failed"} ${job.id}: ${String((err as Error)?.message ?? err)}`);
    } finally {
      clearInterval(heartbeat);
    }
  }
}

const recovered = await queue.recoverStale();
if (recovered) log(`recovered ${recovered} stale job(s)`);
const staleTimer = setInterval(() => void queue.recoverStale().catch(() => {}), 60_000);

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    if (stopping) process.exit(1);
    log(`${sig} received, finishing current jobs…`);
    stopping = true;
  });
}

log(`started with concurrency ${CONCURRENCY}`);
await Promise.all(Array.from({ length: CONCURRENCY }, (_, i) => loop(i + 1)));
clearInterval(staleTimer);
await prisma.$disconnect();
log("stopped");
