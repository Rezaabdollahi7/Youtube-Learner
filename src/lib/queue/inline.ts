import "server-only";
import { after } from "next/server";
import { runJob } from "@/services/jobs";
import type { EnqueueOptions, JobPayloads, JobQueue, JobType } from "./types";
import { TransientJobError } from "./types";

/**
 * Development convenience: runs the job inside the web process after the response is sent
 * (Next.js `after`). No persistence and no retry across restarts — not for production.
 */
export class InlineJobQueue implements JobQueue {
  readonly driver = "inline";

  async enqueue<T extends JobType>(type: T, payload: JobPayloads[T], opts: EnqueueOptions = {}) {
    const maxAttempts = opts.maxAttempts ?? 3;
    after(async () => {
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          await runJob(type, payload, { attempt, maxAttempts });
          return;
        } catch (err) {
          if (!(err instanceof TransientJobError) || attempt === maxAttempts) {
            console.error(`[inline-queue] ${type} failed`, err);
            return;
          }
          await new Promise((r) => setTimeout(r, 2_000 * attempt));
        }
      }
    });
  }
}
