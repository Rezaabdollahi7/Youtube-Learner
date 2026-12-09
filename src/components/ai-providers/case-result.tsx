"use client";

import { CheckCircle2, Info, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { CASE_CATALOG } from "@/services/ai-providers/catalog";
import type { CaseResult } from "@/services/ai-providers/test-cases";
import { num, seconds } from "./format";

export const caseLabel = (id: string) => CASE_CATALOG.find((c) => c.id === id)?.fa ?? id;

/** One test result: verdict, timings, each check, the error and the returned text. */
export function CaseResultView({ result, title }: { result: CaseResult; title?: string }) {
  return (
    <div className="rounded-md border border-border p-3">
      <div className="flex flex-wrap items-center gap-2">
        {result.ok ? <CheckCircle2 className="size-4 text-success" aria-hidden /> : <XCircle className="size-4 text-danger" aria-hidden />}
        <span className="font-medium">{title ?? caseLabel(result.caseId)}</span>
        <Badge tone={result.ok ? "success" : "danger"}>{result.ok ? "موفق" : "ناموفق"}</Badge>
        <span className="text-caption text-muted">زمان: {seconds(result.latencyMs)}</span>
        {result.firstTokenMs !== undefined && <span className="text-caption text-muted">اولین تکه: {seconds(result.firstTokenMs)}</span>}
        {result.chunks !== undefined && <span className="text-caption text-muted">تکه‌ها: {num(result.chunks)}</span>}
        {result.outputChars > 0 && <span className="text-caption text-muted">نویسه‌ها: {num(result.outputChars)}</span>}
        {result.servedModel && (
          <span className="text-caption text-muted">
            مدل پاسخ‌دهنده: <bdi dir="ltr">{result.servedModel}</bdi>
          </span>
        )}
      </div>

      {result.error && (
        <p className="mt-2 rounded-sm bg-danger-soft px-2.5 py-1.5 text-caption text-danger">
          <bdi dir="ltr" className="font-mono">
            {result.error.code}: {result.error.message}
          </bdi>
        </p>
      )}

      {result.checks.length > 0 && (
        <ul className="mt-2 flex flex-col gap-1 text-caption">
          {result.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-1.5">
              {c.severity === "info" ? (
                <Info className={c.ok ? "mt-0.5 size-3.5 text-muted" : "mt-0.5 size-3.5 text-accent-text"} aria-hidden />
              ) : c.ok ? (
                <CheckCircle2 className="mt-0.5 size-3.5 text-success" aria-hidden />
              ) : (
                <XCircle className="mt-0.5 size-3.5 text-danger" aria-hidden />
              )}
              <span>
                <bdi dir="ltr">{c.label}</bdi>
                {c.detail && (
                  <span className="text-muted">
                    {" "}
                    — <bdi dir="ltr">{c.detail}</bdi>
                  </span>
                )}
                {c.severity === "info" && <span className="text-subtle"> (اطلاعاتی)</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      {result.preview && (
        <details className="mt-2">
          <summary className="cursor-pointer text-caption text-primary-text">پاسخ دریافتی</summary>
          <pre dir="auto" className="mt-1.5 max-h-80 overflow-auto rounded-sm bg-surface-muted p-2.5 text-caption leading-6 whitespace-pre-wrap">
            {result.preview}
          </pre>
        </details>
      )}
    </div>
  );
}
