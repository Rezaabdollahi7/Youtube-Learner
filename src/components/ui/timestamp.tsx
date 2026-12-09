"use client";

import { Play } from "lucide-react";
import { formatTimestamp } from "@/lib/utils/digits";
import { cn } from "@/lib/utils/cn";

/**
 * Clickable LTR timestamp chip. In the workspace (Phase 4) `onSeek` is wired to the
 * player context; elsewhere it renders as a static chip.
 */
export function Timestamp({ ms, onSeek, className }: { ms: number; onSeek?: (ms: number) => void; className?: string }) {
  const label = formatTimestamp(ms);
  const cls = cn(
    "inline-flex h-6 items-center gap-1 rounded-full bg-primary-soft px-2 font-sans text-caption font-semibold tabular-nums text-primary-text",
    onSeek && "cursor-pointer transition-colors hover:brightness-95",
    className,
  );
  if (!onSeek)
    return (
      <span dir="ltr" className={cls}>
        {label}
      </span>
    );
  return (
    <button type="button" dir="ltr" className={cls} onClick={() => onSeek(ms)} aria-label={`پخش از ${label}`}>
      <Play className="size-3 fill-current" aria-hidden />
      {label}
    </button>
  );
}
