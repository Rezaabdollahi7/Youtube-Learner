"use client";

import { Search, Volume2 } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/state";
import { cn } from "@/lib/utils/cn";
import { toFaDigits } from "@/lib/utils/digits";
import type { WorkspaceData } from "@/services/workspace/load";
import { CATEGORY_FA, LEVEL_FA, type Category, type Level } from "./labels";
import { SeekTimestamp } from "./seek-timestamp";

const LEVEL_TONE = { BEGINNER: "success", INTERMEDIATE: "warning", ADVANCED: "danger" } as const;

const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;
function speak(text: string) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  u.rate = 0.9;
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(u);
}

function FilterChips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: T | "ALL"; label: string; count: number }[];
  value: T | "ALL";
  onChange: (v: T | "ALL") => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          disabled={o.count === 0 && o.value !== "ALL"}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-body transition-colors disabled:opacity-40",
            value === o.value ? "border-primary bg-primary-soft text-primary-text" : "border-border text-muted hover:border-border-strong hover:text-text",
          )}
        >
          {o.label}
          <span className="text-caption tabular-nums opacity-70">{toFaDigits(o.count)}</span>
        </button>
      ))}
    </div>
  );
}

export function VocabularyTab({ items }: { items: WorkspaceData["vocabulary"] }) {
  const [category, setCategory] = useState<Category | "ALL">("ALL");
  const [level, setLevel] = useState<Level | "ALL">("ALL");
  const [query, setQuery] = useState("");
  const speechOk = useSyncExternalStore(() => () => {}, canSpeak, () => false);

  const q = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      items.filter(
        (v) =>
          (category === "ALL" || v.category === category) &&
          (level === "ALL" || v.difficulty === level) &&
          (!q || v.term.toLowerCase().includes(q) || v.meaningFa.includes(q) || v.definitionEn.toLowerCase().includes(q)),
      ),
    [items, category, level, q],
  );

  const count = (pred: (v: (typeof items)[number]) => boolean) => items.filter(pred).length;
  const categoryOptions = [
    { value: "ALL" as const, label: "همه", count: items.length },
    ...(Object.keys(CATEGORY_FA) as Category[]).map((c) => ({ value: c, label: CATEGORY_FA[c], count: count((v) => v.category === c) })),
  ];
  const levelOptions = [
    { value: "ALL" as const, label: "همهٔ سطح‌ها", count: items.length },
    ...(Object.keys(LEVEL_FA) as Level[]).map((l) => ({ value: l, label: LEVEL_FA[l], count: count((v) => v.difficulty === l) })),
  ];

  if (items.length === 0) return <EmptyState title="واژه‌ای ثبت نشده" description="برای این ویدیو واژه یا اصطلاح قابل‌توجهی پیدا نشد." />;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-3">
        <FilterChips label="دسته" options={categoryOptions} value={category} onChange={setCategory} />
        <FilterChips label="سطح" options={levelOptions} value={level} onChange={setLevel} />
        <label className="relative block">
          <span className="sr-only">جست‌وجو در واژه‌ها</span>
          <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-subtle" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="جست‌وجوی واژه یا معنی…"
            className="h-10 w-full rounded-md border border-border bg-surface ps-9 pe-3 text-body outline-none transition-colors hover:border-border-strong focus:border-primary focus:ring-2 focus:ring-primary/25"
          />
        </label>
      </div>

      <p className="text-caption text-muted" aria-live="polite">
        {toFaDigits(visible.length)} مورد
      </p>

      {visible.length === 0 ? (
        <EmptyState title="موردی پیدا نشد" description="فیلترها یا عبارت جست‌وجو را تغییر دهید." />
      ) : (
        <ul className="grid gap-3 xl:grid-cols-2">
          {visible.map((v) => (
            <li key={v.id} className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-1.5">
                  <span dir="ltr" className="font-display text-h3 font-bold">
                    {v.term}
                  </span>
                  {speechOk && (
                    <button
                      type="button"
                      onClick={() => speak(v.term)}
                      aria-label={`تلفظ ${v.term}`}
                      className="grid size-7 shrink-0 place-items-center rounded-full text-muted hover:bg-surface-muted hover:text-text"
                    >
                      <Volume2 className="size-4" aria-hidden />
                    </button>
                  )}
                </div>
                <SeekTimestamp ms={v.occurrenceMs} className="shrink-0" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="primary">{CATEGORY_FA[v.category]}</Badge>
                <Badge tone={LEVEL_TONE[v.difficulty]}>{LEVEL_FA[v.difficulty]}</Badge>
              </div>
              <p className="text-body-lg font-medium">{v.meaningFa}</p>
              <p dir="ltr" className="text-start text-body text-muted">
                {v.definitionEn}
              </p>
              <p dir="ltr" className="border-s-2 border-primary/40 ps-3 text-start text-body italic">
                {v.exampleEn}
              </p>
              <p className="text-body text-muted">
                <span className="font-medium text-text">در این ویدیو: </span>
                {v.contextFa}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
