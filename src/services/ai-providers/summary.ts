import type { CaseId, CaseResult } from "./test-cases";

export interface LatencyStats {
  avg: number | null;
  min: number | null;
  max: number | null;
}

export interface ProviderSummary {
  providerKey: string;
  providerName: string;
  model: string;
  runs: number;
  passed: number;
  successRate: number;
  /** Over successful results only: a fast failure is not a fast answer. */
  latency: LatencyStats;
  firstTokenMs: LatencyStats;
  byCase: Partial<Record<CaseId, { runs: number; passed: number; latency: LatencyStats }>>;
  errors: { caseId: CaseId; code: string; message: string; count: number }[];
}

export function latencyStats(values: number[]): LatencyStats {
  if (!values.length) return { avg: null, min: null, max: null };
  return { avg: Math.round(values.reduce((a, b) => a + b, 0) / values.length), min: Math.min(...values), max: Math.max(...values) };
}

/** Aggregates comparison results per provider (used by the UI and the CLI report). */
export function summarize(rows: { providerKey: string; providerName: string; model: string; result: CaseResult }[]): ProviderSummary[] {
  const groups = new Map<string, typeof rows>();
  for (const r of rows) groups.set(r.providerKey, [...(groups.get(r.providerKey) ?? []), r]);
  return [...groups.values()].map((list) => {
    const first = list[0]!;
    const ok = list.filter((r) => r.result.ok);
    const byCase: ProviderSummary["byCase"] = {};
    for (const r of list) {
      const c = (byCase[r.result.caseId] ??= { runs: 0, passed: 0, latency: { avg: null, min: null, max: null } });
      c.runs++;
      if (r.result.ok) c.passed++;
    }
    for (const id of Object.keys(byCase) as CaseId[])
      byCase[id]!.latency = latencyStats(list.filter((r) => r.result.caseId === id && r.result.ok).map((r) => r.result.latencyMs));
    const errors = new Map<string, ProviderSummary["errors"][number]>();
    for (const r of list) {
      if (r.result.ok) continue;
      const code = r.result.error?.code ?? "CHECK_FAILED";
      const message = r.result.error?.message ?? r.result.checks.filter((c) => !c.ok && c.severity === "required").map((c) => `${c.label}${c.detail ? ` (${c.detail})` : ""}`).join("; ");
      const key = `${r.result.caseId}|${code}|${message.slice(0, 120)}`;
      const e = errors.get(key);
      if (e) e.count++;
      else errors.set(key, { caseId: r.result.caseId, code, message, count: 1 });
    }
    return {
      providerKey: first.providerKey,
      providerName: first.providerName,
      model: first.model,
      runs: list.length,
      passed: ok.length,
      successRate: list.length ? ok.length / list.length : 0,
      latency: latencyStats(ok.map((r) => r.result.latencyMs)),
      firstTokenMs: latencyStats(list.flatMap((r) => (r.result.firstTokenMs === undefined ? [] : [r.result.firstTokenMs]))),
      byCase,
      errors: [...errors.values()],
    };
  });
}
