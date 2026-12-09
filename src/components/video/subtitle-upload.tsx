"use client";

import { FileText, Upload, X } from "lucide-react";
import { useId, useRef, useState, useTransition, type DragEvent } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/state";
import { cn } from "@/lib/utils/cn";
import { toFaDigits } from "@/lib/utils/digits";

/** Mirrors SUBTITLE_MAX_BYTES on the server (the server re-checks everything). */
const MAX_BYTES = 1_000_000;
const ACCEPT = ".srt,.vtt";

interface UploadError {
  message: string;
  issues?: string[];
}

function clientCheck(file: File): UploadError | null {
  if (!/\.(srt|vtt)$/i.test(file.name)) return { message: "فقط فایل‌های ‎.srt‎ و ‎.vtt‎ پذیرفته می‌شوند." };
  if (file.size === 0) return { message: "فایل خالی است." };
  if (file.size > MAX_BYTES) return { message: `حجم فایل بیشتر از ${toFaDigits(1)} مگابایت است.` };
  return null;
}

const formatSize = (bytes: number) => (bytes < 1024 ? `${toFaDigits(bytes)} بایت` : `${toFaDigits(Math.ceil(bytes / 1024))} کیلوبایت`);

/**
 * Alternative transcript source: the user uploads an English SRT or VTT file for the video.
 * Shown only after a failure that subtitles can fix.
 */
export function SubtitleUpload({ videoId, onUploaded }: { videoId: string; onUploaded: () => void }) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<UploadError | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();

  const choose = (f: File | undefined | null) => {
    if (!f) return;
    setError(clientCheck(f));
    setFile(f);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    choose(e.dataTransfer.files[0]);
  };

  const clear = () => {
    setFile(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  };

  const submit = () =>
    startTransition(async () => {
      if (!file || clientCheck(file)) return;
      setError(null);
      const body = new FormData();
      body.set("file", file);
      try {
        const res = await fetch(`/api/videos/${videoId}/transcript`, { method: "POST", body });
        if (res.ok) {
          clear();
          onUploaded();
          return;
        }
        const json = (await res.json().catch(() => null)) as { error?: UploadError } | null;
        setError(json?.error ?? { message: "بارگذاری ناموفق بود. دوباره امتحان کنید." });
      } catch {
        setError({ message: "اتصال برقرار نشد. دوباره امتحان کنید." });
      }
    });

  return (
    <section aria-labelledby={`${inputId}-title`} className="rounded-lg border border-border bg-surface-muted/50 p-4">
      <h3 id={`${inputId}-title`} className="text-body font-semibold">
        بارگذاری زیرنویس انگلیسی
      </h3>
      <p className="mt-1 text-caption text-muted">
        اگر فایل زیرنویس انگلیسی این ویدیو را دارید (SRT یا VTT، حداکثر {toFaDigits(1)} مگابایت)، آن را بارگذاری کنید تا تحلیل
        با همان زیرنویس انجام شود.
      </p>

      <label
        htmlFor={inputId}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={cn(
          "mt-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border-strong bg-surface px-4 py-6 text-center transition-colors",
          "hover:border-primary focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/30",
          dragging && "border-primary bg-primary-soft",
        )}
      >
        <Upload className="size-5 text-muted" aria-hidden />
        <span className="text-body">
          فایل را اینجا رها کنید یا <span className="font-medium text-primary-text">انتخاب کنید</span>
        </span>
        <span dir="ltr" className="text-caption text-subtle">
          .srt · .vtt
        </span>
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={ACCEPT}
          className="sr-only"
          onChange={(e) => choose(e.target.files?.[0])}
        />
      </label>

      {file && (
        <div className="mt-3 flex items-center gap-3 rounded-md border border-border bg-surface px-3 py-2">
          <FileText className="size-4 shrink-0 text-muted" aria-hidden />
          <span dir="ltr" className="min-w-0 flex-1 truncate text-start text-body">
            {file.name}
          </span>
          <span className="shrink-0 text-caption text-subtle">{formatSize(file.size)}</span>
          <Button variant="ghost" size="icon-sm" onClick={clear} aria-label="حذف فایل" disabled={pending}>
            <X />
          </Button>
        </div>
      )}

      {error && (
        <Alert className="mt-3">
          <p>{error.message}</p>
          {error.issues && error.issues.length > 0 && (
            <ul className="mt-1.5 list-disc space-y-0.5 ps-5 text-caption">
              {error.issues.map((issue) => (
                <li key={issue}>{issue}</li>
              ))}
            </ul>
          )}
        </Alert>
      )}

      <div className="mt-3">
        <Button onClick={submit} loading={pending} disabled={!file || !!clientCheck(file)}>
          <Upload /> بارگذاری و تحلیل
        </Button>
      </div>
    </section>
  );
}
