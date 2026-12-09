"use client";

import { ChevronDown, Play } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils/cn";
import { formatTimestamp, toFaDigits } from "@/lib/utils/digits";
import type { WorkspaceData } from "@/services/workspace/load";
import { chapterAt } from "./labels";
import { useCurrentMs, usePlayer } from "./player-context";

export function TimelineTab({ chapters }: { chapters: WorkspaceData["chapters"] }) {
  const { seekTo } = usePlayer();
  const current = chapterAt(chapters, useCurrentMs(1000));
  const [open, setOpen] = useState<Set<number>>(() => new Set([0]));
  const toggle = (i: number) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <ol className="flex flex-col gap-2.5">
      {chapters.map((c, i) => {
        const isCurrent = i === current;
        const expanded = open.has(i);
        const panelId = `chapter-${i}`;
        return (
          <li
            key={c.index}
            className={cn(
              "rounded-lg border bg-surface transition-colors",
              isCurrent ? "border-primary/50 ring-1 ring-primary/20" : "border-border",
            )}
          >
            <div className="flex items-start gap-3 p-3.5 sm:p-4">
              <button
                type="button"
                onClick={() => seekTo(c.startMs)}
                aria-label={`پخش از ${formatTimestamp(c.startMs)}`}
                className={cn(
                  "grid size-9 shrink-0 place-items-center rounded-full text-body font-semibold transition-colors",
                  isCurrent ? "bg-primary text-on-primary" : "bg-surface-muted text-muted hover:bg-primary-soft hover:text-primary-text",
                )}
              >
                {isCurrent ? <Play className="size-3.5 fill-current" aria-hidden /> : toFaDigits(i + 1)}
              </button>
              <button
                type="button"
                onClick={() => toggle(i)}
                aria-expanded={expanded}
                aria-controls={panelId}
                className="flex min-w-0 flex-1 items-start justify-between gap-3 text-start"
              >
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{c.titleFa}</span>
                    {isCurrent && (
                      <Badge tone="primary" dot pulse>
                        در حال پخش
                      </Badge>
                    )}
                  </span>
                  <span dir="ltr" className="mt-0.5 block text-start text-caption text-muted">
                    {c.titleEn}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span dir="ltr" className="text-caption tabular-nums text-muted">
                    {formatTimestamp(c.startMs)} – {formatTimestamp(c.endMs)}
                  </span>
                  <ChevronDown className={cn("size-4 text-subtle transition-transform", expanded && "rotate-180")} aria-hidden />
                </span>
              </button>
            </div>
            {expanded && (
              <div id={panelId} className="border-t border-border px-4 pt-3 pb-4 sm:ps-16">
                <p className="text-body-lg leading-8">{c.explanationFa}</p>
                {c.keyPoints.length > 0 && (
                  <ul className="mt-3 flex flex-col gap-1.5">
                    {c.keyPoints.map((k, j) => (
                      <li key={j} className="flex items-start gap-2 text-body text-muted">
                        <span aria-hidden className="mt-2.5 size-1 shrink-0 rounded-full bg-muted" />
                        {k}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
