import "server-only";
import type { PrismaClient } from "@prisma/client";
import { logAiCall, redact } from "@/lib/ai/call-log";
import { AiError } from "@/lib/ai/errors";
import { createProvider, type ProviderSpec } from "@/lib/ai/registry";
import { caseById, type CaseId, type CaseResult } from "./test-cases";

const PREVIEW_CHARS = 4_000;

/**
 * Runs one test case against one provider. Retries are off and nothing falls back, so the
 * result shows exactly how the provider behaved. Results are logged (source "test") for the
 * reliability stats; the key is scrubbed from everything returned or stored.
 */
export async function runCase(spec: ProviderSpec, caseId: CaseId, opts: { db?: PrismaClient; signal?: AbortSignal } = {}): Promise<CaseResult> {
  const tc = caseById(caseId);
  if (!tc) throw new Error(`Unknown test case ${caseId}`);
  const provider = createProvider(spec, { maxAttempts: 1, maxConcurrent: 10 });
  const started = Date.now();
  let result: CaseResult;
  try {
    const out = await tc.run({
      provider,
      withModel: (model) => createProvider({ ...spec, model }, { maxAttempts: 1 }),
      model: spec.model,
      signal: opts.signal,
    });
    const required = out.checks.filter((c) => c.severity === "required");
    result = { caseId, ...out, latencyMs: out.latencyMs ?? Date.now() - started, ok: required.every((c) => c.ok) };
  } catch (err) {
    if (opts.signal?.aborted) throw err;
    const code = err instanceof AiError ? err.code : "UNKNOWN";
    const message = err instanceof Error ? err.message : String(err);
    result = { caseId, ok: false, latencyMs: Date.now() - started, outputChars: 0, preview: "", checks: [], error: { code, message } };
  }
  result.preview = redact(result.preview, spec.apiKey, PREVIEW_CHARS);
  if (result.error) result.error.message = redact(result.error.message, spec.apiKey, 1_000);
  if (opts.db) {
    const failed = result.error ?? (result.ok ? undefined : { code: "CHECK_FAILED", message: result.checks.filter((c) => !c.ok && c.severity === "required").map((c) => `${c.label}${c.detail ? ` (${c.detail})` : ""}`).join("; ") });
    await logAiCall(opts.db, { spec, source: "test", operation: caseId, purpose: caseId, ok: result.ok, latencyMs: result.latencyMs, firstTokenMs: result.firstTokenMs, error: failed });
  }
  return result;
}

export interface ComparisonEvent {
  type: "result";
  providerKey: string;
  providerName: string;
  model: string;
  run: number;
  result: CaseResult;
}

/**
 * Runs the same cases on several providers. Providers run in parallel (separate endpoints);
 * each provider's requests run one after another, so no provider is flooded.
 */
export async function runComparison(
  specs: ProviderSpec[],
  caseIds: CaseId[],
  repeat: number,
  onEvent: (e: ComparisonEvent) => void | Promise<void>,
  opts: { db?: PrismaClient; signal?: AbortSignal } = {},
): Promise<void> {
  await Promise.all(
    specs.map(async (spec) => {
      for (let run = 1; run <= repeat; run++) {
        for (const caseId of caseIds) {
          if (opts.signal?.aborted) return;
          const result = await runCase(spec, caseId, opts);
          await onEvent({ type: "result", providerKey: spec.key, providerName: spec.name, model: spec.model, run, result });
        }
      }
    }),
  );
}
