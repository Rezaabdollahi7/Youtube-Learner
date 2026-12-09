import "server-only";
import type { PrismaClient } from "@prisma/client";
import { latencyStats, type LatencyStats } from "./summary";

export interface SourceStats {
  calls: number;
  ok: number;
  successRate: number | null;
  latency: LatencyStats;
}

export interface ProviderStats {
  app: SourceStats;
  test: SourceStats;
  recentErrors: { at: string; source: string; purpose: string | null; code: string | null; message: string | null }[];
  lastSuccessAt: string | null;
}

const STATS_DAYS = 7;
const MAX_ROWS = 5_000;

const sourceStats = (rows: { ok: boolean; latencyMs: number }[]): SourceStats => ({
  calls: rows.length,
  ok: rows.filter((r) => r.ok).length,
  successRate: rows.length ? rows.filter((r) => r.ok).length / rows.length : null,
  latency: latencyStats(rows.filter((r) => r.ok).map((r) => r.latencyMs)),
});

/**
 * Reliability over the last 7 days, per provider ("env" for the .env provider): app traffic
 * (each HTTP attempt of analyses and chats) and test runs, kept apart.
 */
export async function providerStats(db: PrismaClient): Promise<Record<string, ProviderStats>> {
  const since = new Date(Date.now() - STATS_DAYS * 24 * 3_600_000);
  const rows = await db.aiCallLog.findMany({
    where: { createdAt: { gte: since } },
    orderBy: { createdAt: "desc" },
    take: MAX_ROWS,
    select: { providerId: true, source: true, ok: true, latencyMs: true, createdAt: true, purpose: true, errorCode: true, errorMessage: true },
  });
  const byProvider = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = r.providerId ?? "env";
    byProvider.set(key, [...(byProvider.get(key) ?? []), r]);
  }
  const out: Record<string, ProviderStats> = {};
  for (const [key, list] of byProvider) {
    out[key] = {
      app: sourceStats(list.filter((r) => r.source === "app")),
      test: sourceStats(list.filter((r) => r.source === "test")),
      recentErrors: list
        .filter((r) => !r.ok)
        .slice(0, 5)
        .map((r) => ({ at: r.createdAt.toISOString(), source: r.source, purpose: r.purpose, code: r.errorCode, message: r.errorMessage })),
      lastSuccessAt: list.find((r) => r.ok)?.createdAt.toISOString() ?? null,
    };
  }
  return out;
}
