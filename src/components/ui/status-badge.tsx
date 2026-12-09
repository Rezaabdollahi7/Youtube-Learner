import type { AnalysisStatus } from "@prisma/client";
import { Badge, type BadgeProps } from "./badge";

const MAP: Record<AnalysisStatus, { label: string; tone: BadgeProps["tone"]; pulse?: boolean }> = {
  PENDING: { label: "در صف", tone: "neutral", pulse: true },
  FETCHING_METADATA: { label: "دریافت اطلاعات", tone: "primary", pulse: true },
  EXTRACTING_TRANSCRIPT: { label: "استخراج زیرنویس", tone: "primary", pulse: true },
  ANALYZING: { label: "در حال تحلیل", tone: "primary", pulse: true },
  COMPLETED: { label: "آماده", tone: "success" },
  FAILED: { label: "ناموفق", tone: "danger" },
};

export function StatusBadge({ status }: { status: AnalysisStatus }) {
  const s = MAP[status];
  return (
    <Badge tone={s.tone} dot pulse={s.pulse}>
      {s.label}
    </Badge>
  );
}
