import type { AnalysisStatus } from "@prisma/client";
import { Check, X } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { toFaDigits } from "@/lib/utils/digits";

const STEPS = [
  { key: "FETCHING_METADATA", label: "دریافت اطلاعات" },
  { key: "EXTRACTING_TRANSCRIPT", label: "استخراج زیرنویس" },
  { key: "ANALYZING", label: "تحلیل" },
  { key: "COMPLETED", label: "آماده" },
] as const;

export type StepKey = (typeof STEPS)[number]["key"];

/**
 * Numbered stepper (ref 04) mapping AnalysisStatus to four steps. Four equal columns with
 * the label under each circle, so it fits narrow cards without truncating or scrolling.
 */
export function ProcessingStepper({
  status,
  failedAt,
  className,
}: {
  status: AnalysisStatus;
  /** For FAILED: the step that failed. */
  failedAt?: StepKey;
  className?: string;
}) {
  const failedIndex = status === "FAILED" ? STEPS.findIndex((s) => s.key === (failedAt ?? "ANALYZING")) : -1;
  const current = status === "PENDING" ? 0 : status === "FAILED" ? failedIndex : STEPS.findIndex((s) => s.key === status);

  return (
    <ol className={cn("grid grid-cols-4", className)} aria-label="مراحل پردازش">
      {STEPS.map((step, i) => {
        const done = status === "COMPLETED" || i < current;
        const active = i === current && status !== "COMPLETED" && status !== "FAILED";
        const failed = i === failedIndex;
        const state = failed ? "ناموفق" : done ? "انجام شد" : active ? "در حال انجام" : "در انتظار";
        return (
          <li key={step.key} className="relative flex flex-col items-center gap-2 text-center" aria-current={active ? "step" : undefined}>
            {/* connector to the next step (towards the end side) */}
            {i < STEPS.length - 1 && (
              <span
                aria-hidden
                className={cn("absolute top-3 start-[calc(50%+18px)] h-px w-[calc(100%-36px)]", done ? "bg-primary" : "bg-border-strong")}
              />
            )}
            <span
              className={cn(
                "relative grid size-6 place-items-center rounded-full text-caption font-semibold",
                done && "bg-primary text-on-primary",
                active && "animate-pulse-soft bg-primary-soft text-primary-text ring-1 ring-primary",
                failed && "bg-danger text-white",
                !done && !active && !failed && "bg-surface-muted text-subtle ring-1 ring-inset ring-border",
              )}
            >
              {failed ? <X className="size-3.5" /> : done ? <Check className="size-3.5" /> : toFaDigits(i + 1)}
            </span>
            <span
              className={cn(
                "text-caption font-medium",
                active ? "text-primary-text" : failed ? "text-danger" : done ? "text-text" : "text-subtle",
              )}
            >
              {step.label}
              <span className="sr-only"> — {state}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
