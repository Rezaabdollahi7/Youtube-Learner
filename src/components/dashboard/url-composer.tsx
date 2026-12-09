"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Check, Link2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils/cn";
import { parseYouTubeUrl, URL_ERROR_FA } from "@/lib/youtube/url";

const schema = z.object({
  url: z.string().superRefine((value, ctx) => {
    const r = parseYouTubeUrl(value);
    if (!r.ok) ctx.addIssue({ code: "custom", message: URL_ERROR_FA[r.reason] });
  }),
});

const REASSURANCE = ["رایگان", "ویدیوی انگلیسی با زیرنویس", "خلاصه، واژه‌ها و پرسش‌وپاسخ"];

/**
 * Hero URL input (ref 03). Validates YouTube URLs inline, then POSTs to /api/videos and
 * opens the video page, which shows live processing status. Server errors (private video,
 * quota, …) are shown inline in Persian.
 */
export function UrlComposer() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { url: "" },
    // Inline validation (PRODUCT.md §5) without flagging a URL that is still being typed:
    // checked when the field loses focus or on submit, then on every change.
    mode: "onTouched",
  });

  const onSubmit = handleSubmit(({ url }) =>
    startTransition(async () => {
      setServerError(undefined);
      try {
        const res = await fetch("/api/videos", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ url }),
        });
        const body = (await res.json().catch(() => null)) as { videoId?: string; error?: { message?: string } } | null;
        if (res.ok && body?.videoId) {
          router.push(`/videos/${body.videoId}`);
          return;
        }
        setServerError(body?.error?.message ?? "ارسال ویدیو ممکن نشد. دوباره امتحان کنید.");
      } catch {
        setServerError("اتصال برقرار نشد. اینترنت‌تان را بررسی کنید.");
      }
    }),
  );

  const error = errors.url?.message ?? serverError;
  return (
    <form onSubmit={onSubmit} noValidate className="w-full">
      <label htmlFor="video-url" className="sr-only">
        لینک ویدیوی یوتیوب
      </label>
      <div
        className={cn(
          "flex h-14 items-center gap-2 rounded-full border bg-surface ps-5 pe-1.5 shadow-sm transition-[border-color,box-shadow]",
          "focus-within:border-primary focus-within:shadow-focus",
          error ? "border-danger" : "border-border-strong hover:border-ink-900/25",
        )}
      >
        <Link2 className="size-5 shrink-0 text-subtle" aria-hidden />
        <input
          id="video-url"
          {...register("url", { onChange: () => setServerError(undefined) })}
          dir="ltr"
          type="url"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://www.youtube.com/watch?v=…"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "video-url-error" : undefined}
          className="h-full min-w-0 flex-1 bg-transparent text-start text-body-lg outline-none placeholder:text-subtle focus-visible:shadow-none"
        />
        <button
          type="submit"
          disabled={pending}
          aria-busy={pending || undefined}
          className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-ink-900 ps-5 pe-1.5 text-body font-semibold text-white transition-colors hover:bg-ink-900/90 disabled:opacity-80"
        >
          {pending ? "در حال ارسال…" : "تحلیل کن"}
          <span className="grid size-8 place-items-center rounded-full bg-primary" aria-hidden>
            {pending ? <Spinner /> : <ArrowLeft className="size-4" />}
          </span>
        </button>
      </div>
      {error && (
        <p id="video-url-error" role="alert" className="mt-2 ps-5 text-caption text-danger">
          {error}
        </p>
      )}
      <ul className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-1.5 text-caption text-muted">
        {REASSURANCE.map((t) => (
          <li key={t} className="inline-flex items-center gap-1.5">
            <Check className="size-3.5 text-primary" aria-hidden />
            {t}
          </li>
        ))}
      </ul>
    </form>
  );
}
