"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { StatusBadge } from "@/components/ui/status-badge";
import { isTerminal, useAnalysisStatus, type AnalysisStatusPayload } from "@/hooks/use-analysis-status";

/** Status chip on a video card that keeps itself up to date while the analysis runs. */
export function LiveStatusBadge({ videoId, initial }: { videoId: string; initial: AnalysisStatusPayload }) {
  const router = useRouter();
  const s = useAnalysisStatus(videoId, initial);
  useEffect(() => {
    if (isTerminal(s.status) && !isTerminal(initial.status)) router.refresh();
  }, [s.status, initial.status, router]);
  return <StatusBadge status={s.status} />;
}
