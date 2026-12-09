"use client";

import { Play } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/state";
import { CASE_CATALOG, STANDARD_CASE_IDS, type CaseId } from "@/services/ai-providers/catalog";
import type { CaseResult } from "@/services/ai-providers/test-cases";
import { api, errorText } from "./api";
import { caseLabel, CaseResultView } from "./case-result";
import { num } from "./format";

/**
 * Runs chosen test cases against one provider, one request after another, and shows each
 * result as it arrives. Every case sends real requests to the provider.
 */
export function TestPanel({ providerId, onDone }: { providerId: string; onDone: () => void }) {
  const [selected, setSelected] = useState<Set<CaseId>>(() => new Set(STANDARD_CASE_IDS));
  const [results, setResults] = useState<CaseResult[]>([]);
  const [running, setRunning] = useState<CaseId | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = (id: CaseId) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function run() {
    setResults([]);
    setError(null);
    try {
      for (const c of CASE_CATALOG.filter((c) => selected.has(c.id))) {
        setRunning(c.id);
        const { result } = await api<{ result: CaseResult }>(`/${providerId}/test`, { method: "POST", body: { caseId: c.id } });
        setResults((r) => [...r, result]);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRunning(null);
      onDone();
    }
  }

  const passed = results.filter((r) => r.ok).length;
  return (
    <div className="flex flex-col gap-3">
      <fieldset className="grid gap-1.5 sm:grid-cols-2">
        <legend className="mb-1.5 text-body font-medium">آزمون‌ها</legend>
        {CASE_CATALOG.map((c) => (
          <label key={c.id} className="flex items-start gap-2 text-body" title={c.hint}>
            <input type="checkbox" className="mt-1.5" checked={selected.has(c.id)} onChange={() => toggle(c.id)} disabled={!!running} />
            <span>
              {c.fa}
              <span className="block text-caption text-muted">{c.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" onClick={run} loading={!!running} disabled={selected.size === 0}>
          <Play aria-hidden />
          اجرای آزمون‌ها
        </Button>
        {running && <span className="text-caption text-muted">در حال اجرا: {caseLabel(running)}…</span>}
        {!running && results.length > 0 && (
          <span className="text-caption text-muted">
            {num(passed)} از {num(results.length)} موفق
          </span>
        )}
      </div>
      {error && <Alert>{error}</Alert>}
      <div className="flex flex-col gap-2" aria-live="polite">
        {results.map((r) => (
          <CaseResultView key={r.caseId} result={r} />
        ))}
      </div>
    </div>
  );
}
