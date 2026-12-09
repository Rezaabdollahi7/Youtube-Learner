import { describe, expect, it } from "vitest";
import { summarize } from "./summary";
import { persianRatio } from "./test-cases";
import type { CaseResult } from "./test-cases";

const res = (caseId: CaseResult["caseId"], ok: boolean, latencyMs: number, error?: CaseResult["error"]): CaseResult => ({
  caseId,
  ok,
  latencyMs,
  outputChars: 1,
  preview: "",
  checks: ok ? [] : [{ id: "x", label: "Answer is in Persian", ok: false, severity: "required", detail: "12%" }],
  error,
});

describe("summarize", () => {
  it("computes success rate and latency over successes only, per provider and per case", () => {
    const rows = [
      { providerKey: "a", providerName: "A", model: "m", result: res("persian", true, 1_000) },
      { providerKey: "a", providerName: "A", model: "m", result: res("persian", true, 3_000) },
      { providerKey: "a", providerName: "A", model: "m", result: res("chat", false, 50, { code: "RATE_LIMITED", message: "429" }) },
      { providerKey: "a", providerName: "A", model: "m", result: res("chat", false, 60, { code: "RATE_LIMITED", message: "429" }) },
      { providerKey: "b", providerName: "B", model: "n", result: res("persian", false, 900) },
    ];
    const [a, b] = summarize(rows);
    expect(a).toMatchObject({ runs: 4, passed: 2, successRate: 0.5, latency: { avg: 2_000, min: 1_000, max: 3_000 } });
    expect(a!.byCase.persian).toMatchObject({ runs: 2, passed: 2 });
    expect(a!.errors).toEqual([{ caseId: "chat", code: "RATE_LIMITED", message: "429", count: 2 }]);
    expect(b).toMatchObject({ runs: 1, passed: 0, latency: { avg: null } });
    expect(b!.errors[0]).toMatchObject({ code: "CHECK_FAILED", message: "Answer is in Persian (12%)" });
  });
});

describe("persianRatio", () => {
  it("measures Persian letters against Latin ones", () => {
    expect(persianRatio("سلام دنیا")).toBe(1);
    expect(persianRatio("hello")).toBe(0);
    expect(persianRatio("یادگیری با spaced repetition")).toBeCloseTo(9 / 25, 2);
    expect(persianRatio("123 !")).toBe(0);
  });
});
