import "server-only";
import { env } from "@/config/env";
import { prisma } from "@/lib/db/prisma";
import { InlineJobQueue } from "./inline";
import { PostgresJobQueue } from "./postgres";
import type { JobQueue } from "./types";

let cached: JobQueue | undefined;

export function getQueue(): JobQueue {
  cached ??= env().QUEUE_DRIVER === "inline" ? new InlineJobQueue() : new PostgresJobQueue(prisma);
  return cached;
}
