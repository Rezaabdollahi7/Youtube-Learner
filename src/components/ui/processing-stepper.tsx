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

/** Horizontal numbered stepper (ref 04) mapping AnalysisStatus to four steps. */
export function ProcessingStepper({
  status,
  failedAt,
  className,
}: {
  status: AnalysisStatus;
  /** For FAILED: the step that failed. */
  failedAt?: (typeof STEPS)[number]["key"];
  className?: string;
}) {
  const failedIndex = status === "FAILED" ? STEPS.findIndex((s) => s.key === (failedAt ?? "ANALYZING")) : -1;
  const current = status === "PENDING" ? 0 : status === "FAILED" ? failedIndex : STEPS.findIndex((s) => s.key === status);

  return (
    <ol className={cn("flex items-center gap-2", className)} aria-label="مراحل پردازش">
      {STEPS.map((step, i) => {
        const done = status === "COMPLETED" || i < current;
        const active = i === current && status !== "COMPLETED" && status !== "FAILED";
        const failed = i === failedIndex;
        return (
          <li key={step.key} className="flex min-w-0 items-center gap-2" aria-current={active ? "step" : undefined}>
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full text-caption font-semibold",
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
                "truncate text-caption font-medium",
                active ? "text-primary-text" : failed ? "text-danger" : done ? "text-text" : "text-subtle",
              )}
            >
              {step.label}
            </span>
            {i < STEPS.length - 1 && <span aria-hidden className="h-px w-4 shrink-0 bg-border-strong sm:w-8" />}
          </li>
        );
      })}
    </ol>
  );
}
