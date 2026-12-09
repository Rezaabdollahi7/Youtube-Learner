import "server-only";
import type { PrismaClient } from "@prisma/client";
import type { ProviderSpec } from "./registry";
import type { AiCallEvent } from "./types";

const RETENTION_MS = 30 * 24 * 3_600_000;
const PRUNE_EVERY_MS = 3_600_000;
let lastPrune = 0;

/** Removes the key if it appears in a message, then truncates. */
export function redact(text: string, secret: string | undefined, max = 500): string {
  const clean = secret && secret.length >= 6 ? text.split(secret).join("[redacted]") : text;
  return clean.length > max ? `${clean.slice(0, max)}…` : clean;
}

export interface CallLogEntry {
  spec: Pick<ProviderSpec, "providerId" | "name" | "model" | "apiKey">;
  source: "app" | "test";
  operation: string;
  purpose?: string;
  ok: boolean;
  latencyMs: number;
  firstTokenMs?: number;
  error?: { code: string; message: string };
}

/** Records one call for the reliability stats. Fire-and-forget: logging never fails a request. */
export function logAiCall(db: PrismaClient, entry: CallLogEntry): Promise<void> {
  const write = db.aiCallLog
    .create({
      data: {
        providerId: entry.spec.providerId,
        providerName: entry.spec.name,
        model: entry.spec.model,
        source: entry.source,
        operation: entry.operation,
        purpose: entry.purpose?.slice(0, 100),
        ok: entry.ok,
        latencyMs: Math.round(entry.latencyMs),
        firstTokenMs: entry.firstTokenMs === undefined ? null : Math.round(entry.firstTokenMs),
        errorCode: entry.error?.code,
        errorMessage: entry.error ? redact(entry.error.message, entry.spec.apiKey) : null,
      },
    })
    .then(() => prune(db));
  return write.catch((err: unknown) => console.warn("[ai] call log write failed", (err as Error)?.message));
}

async function prune(db: PrismaClient) {
  const now = Date.now();
  if (now - lastPrune < PRUNE_EVERY_MS) return;
  lastPrune = now;
  await db.aiCallLog.deleteMany({ where: { createdAt: { lt: new Date(now - RETENTION_MS) } } });
}

/** Observer for app traffic: every HTTP attempt of analyses and chat. */
export const appCallObserver =
  (db: PrismaClient) =>
  (spec: ProviderSpec, e: AiCallEvent): void => {
    if (e.error?.code === "ABORTED") return; // the user left; says nothing about the provider
    void logAiCall(db, { spec, source: "app", operation: e.operation, purpose: e.purpose, ok: e.ok, latencyMs: e.latencyMs, firstTokenMs: e.firstTokenMs, error: e.error });
  };
