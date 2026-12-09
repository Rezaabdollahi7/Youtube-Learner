"use client";

import { ChevronDown, ChevronUp, LocateFixed, Search } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils/cn";
import { formatTimestamp, toFaDigits } from "@/lib/utils/digits";
import type { WorkspaceData } from "@/services/workspace/load";
import { segmentIndexAt } from "./labels";
import { useCurrentMs, usePlayer } from "./player-context";

type Segment = WorkspaceData["segments"][number];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Wrap matches of `re` in `wrap`, leaving the rest as text. */
function highlight(text: string, re: RegExp | null, wrap: (m: string, key: number) => ReactNode): ReactNode {
  if (!re) return text;
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(wrap(m[0], m.index));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

const Line = memo(function Line({
  seg,
  active,
  searchRe,
  vocabRe,
  meanings,
  onSeek,
  register,
}: {
  seg: Segment;
  active: boolean;
  searchRe: RegExp | null;
  vocabRe: RegExp | null;
  meanings: Map<string, string>;
  onSeek: (ms: number) => void;
  register: (i: number, el: HTMLElement | null) => void;
}) {
  const body = searchRe
    ? highlight(seg.text, searchRe, (m, k) => (
        <mark key={k} className="rounded-sm bg-accent-soft px-0.5 text-accent-text">
          {m}
        </mark>
      ))
    : highlight(seg.text, vocabRe, (m, k) => (
        <span key={k} title={meanings.get(m.toLowerCase())} className="underline decoration-primary/50 decoration-dotted decoration-2 underline-offset-4">
          {m}
        </span>
      ));
  return (
    <li ref={(el) => register(seg.index, el)}>
      <button
        type="button"
        dir="ltr"
        onClick={() => onSeek(seg.startMs)}
        aria-current={active ? "true" : undefined}
        className={cn(
          "flex w-full gap-3 rounded-md px-3 py-2 text-start transition-colors",
          active ? "bg-primary-soft" : "hover:bg-surface-muted",
        )}
      >
        <span className={cn("w-12 shrink-0 pt-0.5 text-caption font-semibold tabular-nums", active ? "text-primary-text" : "text-subtle")}>
          {formatTimestamp(seg.startMs)}
        </span>
        <span className={cn("text-body-lg leading-7", active ? "text-text" : "text-text/85")}>{body}</span>
      </button>
    </li>
  );
});

export function TranscriptTab({ segments, chapters, vocabulary }: Pick<WorkspaceData, "segments" | "chapters" | "vocabulary">) {
  const { seekTo } = usePlayer();
  const active = segmentIndexAt(segments, useCurrentMs(250));
  const container = useRef<HTMLDivElement>(null);
  const lines = useRef(new Map<number, HTMLElement>());
  const [follow, setFollow] = useState(true);
  const [query, setQuery] = useState("");
  const [matchPos, setMatchPos] = useState(0);

  const register = useMemo(() => (i: number, el: HTMLElement | null) => (el ? lines.current.set(i, el) : lines.current.delete(i)), []);
  const { vocabRe, meanings } = useMemo(() => {
    const terms = [...new Set(vocabulary.map((v) => v.term))].sort((a, b) => b.length - a.length);
    return {
      vocabRe: terms.length ? new RegExp(`\\b(?:${terms.map(escapeRe).join("|")})\\b`, "gi") : null,
      meanings: new Map(vocabulary.map((v) => [v.term.toLowerCase(), v.meaningFa])),
    };
  }, [vocabulary]);

  const q = query.trim();
  const searchRe = useMemo(() => (q.length >= 2 ? new RegExp(escapeRe(q), "gi") : null), [q]);
  const matches = useMemo(() => (searchRe ? segments.filter((s) => s.text.match(searchRe)).map((s) => s.index) : []), [segments, searchRe]);
  const chapterStarts = useMemo(() => new Map(chapters.map((c) => [segmentIndexAt(segments, c.startMs), c])), [chapters, segments]);

  const scrollToLine = useCallback((i: number) => {
    const box = container.current;
    const el = lines.current.get(i);
    if (box && el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 3, behavior: "smooth" });
  }, []);

  useEffect(() => {
    if (follow && active >= 0 && !searchRe) scrollToLine(active);
  }, [active, follow, searchRe, scrollToLine]);

  // A new search jumps to its first match.
  useEffect(() => {
    if (matches.length) scrollToLine(matches[0]!);
  }, [matches, scrollToLine]);

  const goToMatch = (pos: number) => {
    if (matches.length === 0) return;
    const p = (pos + matches.length) % matches.length;
    setMatchPos(p);
    setFollow(false);
    scrollToLine(matches[p]!);
  };

  const stopFollowing = () => follow && setFollow(false);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">جست‌وجو در متن</span>
          <Search className="pointer-events-none absolute inset-y-0 start-3 my-auto size-4 text-subtle" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setMatchPos(0);
              setFollow(e.target.value.trim().length < 2);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                goToMatch(e.shiftKey ? matchPos - 1 : matchPos + 1);
              }
            }}
            placeholder="جست‌وجو در متن انگلیسی…"
            className="h-10 w-full rounded-md border border-border bg-surface ps-9 pe-3 text-body outline-none transition-colors hover:border-border-strong focus:border-primary focus:ring-2 focus:ring-primary/25"
          />
        </label>
        {searchRe && (
          <div className="flex items-center gap-1">
            <span className="px-1 text-caption tabular-nums text-muted" aria-live="polite">
              {matches.length ? `${toFaDigits(matchPos + 1)} از ${toFaDigits(matches.length)}` : "بدون نتیجه"}
            </span>
            <Button variant="ghost" size="icon-sm" aria-label="نتیجهٔ قبلی" onClick={() => goToMatch(matchPos - 1)} disabled={!matches.length}>
              <ChevronUp />
            </Button>
            <Button variant="ghost" size="icon-sm" aria-label="نتیجهٔ بعدی" onClick={() => goToMatch(matchPos + 1)} disabled={!matches.length}>
              <ChevronDown />
            </Button>
          </div>
        )}
        {!follow && (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              setFollow(true);
              if (active >= 0) scrollToLine(active);
            }}
          >
            <LocateFixed /> دنبال کردن پخش
          </Button>
        )}
      </div>

      <div
        ref={container}
        onWheel={stopFollowing}
        onTouchMove={stopFollowing}
        className="relative max-h-[calc(100dvh-22rem)] min-h-72 overflow-y-auto overscroll-contain rounded-lg border border-border bg-surface p-1.5 lg:max-h-[calc(100dvh-26rem)] lg:min-h-96"
      >
        <ol className="flex flex-col">
          {segments.map((seg) => {
            const chapter = chapterStarts.get(seg.index);
            return (
              <FragmentWithHeader key={seg.index} title={chapter?.titleFa}>
                <Line
                  seg={seg}
                  active={seg.index === active}
                  searchRe={searchRe}
                  vocabRe={vocabRe}
                  meanings={meanings}
                  onSeek={seekTo}
                  register={register}
                />
              </FragmentWithHeader>
            );
          })}
        </ol>
      </div>
      <p className="text-caption text-subtle">روی هر خط بزنید تا ویدیو از همان‌جا پخش شود. واژه‌های زیرخط‌دار در فهرست واژه‌ها هستند.</p>
    </div>
  );
}

function FragmentWithHeader({ title, children }: { title?: string; children: ReactNode }) {
  if (!title) return children;
  return (
    <>
      <li aria-hidden className="sticky top-0 z-10 bg-surface/95 px-3 pt-3 pb-1.5 text-caption font-semibold text-muted backdrop-blur-sm">
        {title}
      </li>
      {children}
    </>
  );
}
