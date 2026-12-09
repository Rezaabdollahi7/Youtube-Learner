"use client";

import type { AnalysisStatus } from "@prisma/client";
import { useEffect, useRef, useState } from "react";

export interface AnalysisStatusPayload {
  status: AnalysisStatus;
  progress: number;
  errorCode: string | null;
  errorMessage: string | null;
  failedStep: AnalysisStatus | null;
  retryable: boolean;
  canUploadSubtitles: boolean;
}

const TERMINAL: ReadonlySet<AnalysisStatus> = new Set(["COMPLETED", "FAILED"]);
export const isTerminal = (s: AnalysisStatus) => TERMINAL.has(s);

/**
 * Polls GET /api/videos/:id/status while the analysis is running: every 2 s for the first
 * minute, then every 5 s. Stops when it reaches COMPLETED/FAILED or the tab is hidden.
 */
export function useAnalysisStatus(videoId: string, initial: AnalysisStatusPayload, { enabled = true } = {}) {
  const [state, setState] = useState(initial);
  const [pollKey, setPollKey] = useState(0);
  const startedAt = useRef(0);

  useEffect(() => {
    if (!enabled || isTerminal(state.status)) return;
    if (!startedAt.current) startedAt.current = Date.now();
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;

    const tick = async () => {
      if (document.visibilityState === "visible") {
        try {
          const res = await fetch(`/api/videos/${videoId}/status`, { cache: "no-store" });
          if (res.ok && !cancelled) {
            const next = (await res.json()) as AnalysisStatusPayload;
            setState(next);
            if (isTerminal(next.status)) return;
          }
        } catch {
          /* offline: keep polling */
        }
      }
      if (!cancelled) timer = setTimeout(tick, Date.now() - startedAt.current < 60_000 ? 2_000 : 5_000);
    };
    timer = setTimeout(tick, 1_500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- restart only on id/enable/retry
  }, [videoId, enabled, pollKey]);

  /** Call after a retry was accepted to resume polling from PENDING. */
  const restart = () => {
    startedAt.current = Date.now();
    setState((s) => ({ ...s, status: "PENDING", progress: 0, errorCode: null, errorMessage: null, failedStep: null, retryable: false, canUploadSubtitles: false }));
    setPollKey((k) => k + 1);
  };

  return { ...state, restart };
}
