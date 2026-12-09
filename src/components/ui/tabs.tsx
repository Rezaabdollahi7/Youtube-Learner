"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

export interface TabItem {
  value: string;
  label: string;
  icon?: ReactNode;
}

/**
 * Pill tabs on a muted track (ref 02). Controlled. Arrow keys follow visual order, which in
 * RTL means ArrowLeft moves to the *next* tab.
 */
export function Tabs({
  items,
  value,
  onChange,
  className,
  "aria-label": ariaLabel,
  idBase,
}: {
  items: TabItem[];
  value: string;
  onChange: (value: string) => void;
  className?: string;
  "aria-label": string;
  /** Prefix for tab ids (`{idBase}-tab-{value}`) so a panel can reference them. */
  idBase?: string;
}) {
  const generated = useId();
  const id = idBase ?? generated;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const i = items.findIndex((t) => t.value === value);
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const step = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key as "ArrowLeft" | "ArrowRight"];
    let next = i;
    if (step) next = (i + step + items.length) % items.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = items.length - 1;
    else return;
    e.preventDefault();
    const target = items[next];
    if (target) {
      onChange(target.value);
      refs.current[next]?.focus();
    }
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        "inline-flex max-w-full gap-1 overflow-x-auto rounded-full bg-surface-muted p-1 ring-1 ring-inset ring-border",
        className,
      )}
    >
      {items.map((t, i) => {
        const selected = t.value === value;
        return (
          <button
            key={t.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`${id}-tab-${t.value}`}
            aria-selected={selected}
            aria-controls={`${id}-panel-${t.value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.value)}
            className={cn(
              "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-body font-medium transition-colors duration-200 [&_svg]:size-4",
              selected ? "bg-surface text-primary-text shadow-sm ring-1 ring-border" : "text-muted hover:text-text",
            )}
          >
            {t.icon}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
