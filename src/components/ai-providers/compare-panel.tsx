"use client";

import { GitCompareArrows, Square } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert } from "@/components/ui/state";
import { CASE_CATALOG, STANDARD_CASE_IDS, type CaseId } from "@/services/ai-providers/catalog";
import type { ComparisonEvent } from "@/services/ai-providers/runner";
import { summarize } from "@/services/ai-providers/summary";
import { errorText } from "./api";
import { caseLabel, CaseResultView } from "./case-result";
import { num, percent, seconds } from "./format";

type Row = Omit<ComparisonEvent, "type">;

/** The same cases on several providers, streamed as they finish, with a summary per provider. */
export function ComparePanel({ providers, onDone }: { providers: { id: string; name: string }[]; onDone: () => void }) {
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(providers.slice(0, 2).map((p) => p.id)));
  const [cases, setCases] = useState<Set<CaseId>>(() => new Set(STANDARD_CASE_IDS));
  const [repeat, setRepeat] = useState(1);
  const [rows, setRows] = useState<Row[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);
  const summary = useMemo(() => summarize(rows), [rows]);

  const flip = <T,>(set: Set<T>, v: T) => {
    const next = new Set(set);
    if (next.has(v)) next.delete(v);
    else next.add(v);
    return next;
  };
  const total = chosen.size * cases.size * repeat;

  async function run() {
    setRows([]);
    setError(null);
    setRunning(true);
    const ctl = new AbortController();
    abort.current = ctl;
    try {
      const res = await fetch("/api/ai-providers/compare", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ providerIds: [...chosen], caseIds: CASE_CATALOG.filter((c) => cases.has(c.id)).map((c) => c.id), repeat }),
        signal: ctl.signal,
      });
      if (!res.ok || !res.body) {
        const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        throw new Error(data?.error?.message ?? "مقایسه شروع نشد.");
      }
      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as ComparisonEvent | { type: "done" } | { type: "error"; message: string };
          if (event.type === "result") setRows((r) => [...r, event]);
          if (event.type === "error") setError("مقایسه با خطا متوقف شد.");
        }
      }
    } catch (err) {
      if (!ctl.signal.aborted) setError(err instanceof Error && !(err instanceof TypeError) ? err.message : errorText(err));
    } finally {
      setRunning(false);
      abort.current = null;
      onDone();
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>مقایسهٔ ارائه‌دهندگان</CardTitle>
      </CardHeader>
      <CardBody className="flex flex-col gap-4">
        <p className="text-caption text-muted">
          پرسش‌های یکسان و بی‌خطر (بدون هیچ دادهٔ شخصی) برای همهٔ ارائه‌دهندگان انتخاب‌شده فرستاده می‌شود. برای سنجش پایداری، هر آزمون را چند بار تکرار کنید: یک پاسخ موفق
          دلیل اطمینان نیست. هر اجرا درخواست واقعی می‌فرستد.
        </p>
        <div className="grid gap-4 md:grid-cols-[1fr_2fr]">
          <fieldset className="flex flex-col gap-1.5">
            <legend className="mb-1.5 text-body font-medium">ارائه‌دهندگان</legend>
            {providers.map((p) => (
              <label key={p.id} className="flex items-center gap-2 text-body">
                <input type="checkbox" checked={chosen.has(p.id)} onChange={() => setChosen((s) => flip(s, p.id))} disabled={running} />
                {p.name}
              </label>
            ))}
            <label className="mt-3 flex items-center gap-2 text-body">
              تکرار:
              <select className="h-8 rounded-md border border-border bg-surface px-2" value={repeat} onChange={(e) => setRepeat(Number(e.target.value))} disabled={running}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {num(n)}
                  </option>
                ))}
              </select>
            </label>
          </fieldset>
          <fieldset className="grid gap-1.5 sm:grid-cols-2">
            <legend className="mb-1.5 text-body font-medium">آزمون‌ها</legend>
            {CASE_CATALOG.map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-body" title={c.hint}>
                <input type="checkbox" checked={cases.has(c.id)} onChange={() => setCases((s) => flip(s, c.id))} disabled={running} />
                {c.fa}
              </label>
            ))}
          </fieldset>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={run} loading={running} disabled={chosen.size === 0 || cases.size === 0}>
            <GitCompareArrows aria-hidden />
            شروع مقایسه
          </Button>
          {running && (
            <Button variant="secondary" onClick={() => abort.current?.abort()}>
              <Square aria-hidden />
              توقف
            </Button>
          )}
          <span className="text-caption text-muted">
            {running ? `${num(rows.length)} از ${num(total)} درخواست انجام شد` : `${num(total)} آزمون (درخواست واقعی)`}
          </span>
        </div>
        {error && <Alert>{error}</Alert>}

        {summary.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-start text-body">
              <thead className="text-caption text-muted">
                <tr className="border-b border-border">
                  <th className="py-2 text-start font-medium">ارائه‌دهنده</th>
                  <th className="py-2 text-start font-medium">موفقیت</th>
                  <th className="py-2 text-start font-medium">میانگین</th>
                  <th className="py-2 text-start font-medium">کمینه</th>
                  <th className="py-2 text-start font-medium">بیشینه</th>
                  <th className="py-2 text-start font-medium">اولین تکه</th>
                  <th className="py-2 text-start font-medium">ناموفق</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((s) => (
                  <tr key={s.providerKey} className="border-b border-border align-top">
                    <td className="py-2">
                      {s.providerName}
                      <bdi dir="ltr" className="block text-caption text-muted">
                        {s.model}
                      </bdi>
                    </td>
                    <td className="py-2">
                      {percent(s.successRate)}
                      <span className="block text-caption text-muted">
                        {num(s.passed)}/{num(s.runs)}
                      </span>
                    </td>
                    <td className="py-2">{seconds(s.latency.avg)}</td>
                    <td className="py-2">{seconds(s.latency.min)}</td>
                    <td className="py-2">{seconds(s.latency.max)}</td>
                    <td className="py-2">{seconds(s.firstTokenMs.avg)}</td>
                    <td className="py-2">{num(s.runs - s.passed)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="mt-4 w-full min-w-[640px] text-body">
              <thead className="text-caption text-muted">
                <tr className="border-b border-border">
                  <th className="py-2 text-start font-medium">آزمون</th>
                  {summary.map((s) => (
                    <th key={s.providerKey} className="py-2 text-start font-medium">
                      {s.providerName}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {CASE_CATALOG.filter((c) => summary.some((s) => s.byCase[c.id])).map((c) => (
                  <tr key={c.id} className="border-b border-border">
                    <td className="py-2">{c.fa}</td>
                    {summary.map((s) => {
                      const b = s.byCase[c.id];
                      return (
                        <td key={s.providerKey} className="py-2">
                          {b ? (
                            <>
                              <span className={b.passed === b.runs ? "text-success" : b.passed ? "text-accent-text" : "text-danger"}>
                                {num(b.passed)}/{num(b.runs)}
                              </span>{" "}
                              <span className="text-caption text-muted">{seconds(b.latency.avg)}</span>
                            </>
                          ) : (
                            "—"
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {summary.some((s) => s.errors.length) && (
          <div className="flex flex-col gap-2">
            <h4 className="text-body font-semibold">خطاها</h4>
            {summary.map((s) =>
              s.errors.map((e) => (
                <p key={`${s.providerKey}-${e.caseId}-${e.code}-${e.message}`} className="text-caption">
                  <span className="font-medium">{s.providerName}</span> · {caseLabel(e.caseId)} · {num(e.count)}×{" "}
                  <bdi dir="ltr" className="font-mono text-danger">
                    {e.code}: {e.message}
                  </bdi>
                </p>
              )),
            )}
          </div>
        )}

        {rows.length > 0 && (
          <details>
            <summary className="cursor-pointer text-body text-primary-text">جزئیات همهٔ پاسخ‌ها ({num(rows.length)})</summary>
            <div className="mt-2 flex flex-col gap-2">
              {rows.map((r, i) => (
                <CaseResultView key={i} result={r.result} title={`${r.providerName} · ${caseLabel(r.result.caseId)} · اجرای ${num(r.run)}`} />
              ))}
            </div>
          </details>
        )}
      </CardBody>
    </Card>
  );
}
