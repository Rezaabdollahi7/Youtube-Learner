"use client";

import { RotateCcw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ProcessingStepper } from "@/components/ui/processing-stepper";
import { Alert } from "@/components/ui/state";
import { StatusBadge } from "@/components/ui/status-badge";
import { isTerminal, useAnalysisStatus, type AnalysisStatusPayload } from "@/hooks/use-analysis-status";
import { toFaDigits } from "@/lib/utils/digits";
import { SubtitleUpload } from "./subtitle-upload";

const STEP_HINT: Partial<Record<AnalysisStatusPayload["status"], string>> = {
  PENDING: "در صف پردازش است…",
  FETCHING_METADATA: "در حال دریافت اطلاعات ویدیو از یوتیوب…",
  EXTRACTING_TRANSCRIPT: "در حال دریافت و آماده‌سازی زیرنویس انگلیسی…",
  ANALYZING: "هوش مصنوعی در حال تحلیل محتوا است. ممکن است چند دقیقه طول بکشد.",
};

const QUEUED_TOO_LONG_MS = 30_000;

export function AnalysisStatusPanel({ videoId, initial }: { videoId: string; initial: AnalysisStatusPayload }) {
  const router = useRouter();
  const s = useAnalysisStatus(videoId, initial);
  const [retryError, setRetryError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const [queuedLong, setQueuedLong] = useState(false);

  // A job that sits in the queue this long usually means the worker process is not running.
  useEffect(() => {
    if (s.status !== "PENDING") return;
    const t = setTimeout(() => setQueuedLong(true), QUEUED_TOO_LONG_MS);
    return () => {
      clearTimeout(t);
      setQueuedLong(false);
    };
  }, [s.status]);

  // When the analysis finishes, re-render the server page so it can show the result.
  useEffect(() => {
    if (s.status === "COMPLETED" && initial.status !== "COMPLETED") router.refresh();
  }, [s.status, initial.status, router]);

  const retry = () =>
    startTransition(async () => {
      setRetryError(undefined);
      const res = await fetch(`/api/videos/${videoId}/retry`, { method: "POST" });
      if (res.ok) s.restart();
      else setRetryError(((await res.json().catch(() => null)) as { error?: { message?: string } } | null)?.error?.message ?? "تلاش دوباره ممکن نشد.");
    });

  const failedAt = s.failedStep && s.failedStep !== "PENDING" && s.failedStep !== "FAILED" && s.failedStep !== "COMPLETED" ? s.failedStep : undefined;

  return (
    <Card className="p-5 sm:p-6" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-h3 font-semibold">وضعیت تحلیل</h2>
        <StatusBadge status={s.status} />
      </div>
      <ProcessingStepper status={s.status} failedAt={failedAt} className="mt-6" />
      {!isTerminal(s.status) && (
        <div className="mt-5">
          <div
            className="h-1.5 overflow-hidden rounded-full bg-surface-muted"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={s.progress}
            aria-label="پیشرفت تحلیل"
          >
            <div className="h-full rounded-full bg-primary transition-[width] duration-500 ease-out-soft" style={{ width: `${Math.max(4, s.progress)}%` }} />
          </div>
          <p className="mt-2.5 text-body text-muted">
            {STEP_HINT[s.status]} <span className="text-subtle">({toFaDigits(s.progress)}٪)</span>
          </p>
          <p className="mt-1 text-caption text-subtle">لازم نیست این صفحه باز بماند؛ نتیجه در داشبورد هم نمایش داده می‌شود.</p>
          {queuedLong && s.status === "PENDING" && (
            <Alert tone="warning" className="mt-3">
              پردازش هنوز شروع نشده است. اگر برنامهٔ پردازشگر اجرا نمی‌شود، آن را با <code dir="ltr">npm run worker</code> اجرا کنید
              (یا <code dir="ltr">npm run dev:all</code>).
            </Alert>
          )}
        </div>
      )}
      {s.status === "FAILED" && (
        <div className="mt-5 flex flex-col gap-3">
          <Alert>{s.errorMessage ?? "پردازش ناموفق بود."}</Alert>
          {retryError && <Alert>{retryError}</Alert>}
          {s.retryable && (
            <div>
              <Button variant="secondary" onClick={retry} loading={pending}>
                <RotateCcw className="rtl:-scale-x-100" /> تلاش دوباره
              </Button>
            </div>
          )}
          {s.canUploadSubtitles && <SubtitleUpload videoId={videoId} onUploaded={s.restart} />}
        </div>
      )}
    </Card>
  );
}
