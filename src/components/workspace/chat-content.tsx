"use client";

import { BookOpen } from "lucide-react";
import type { ReactNode } from "react";
import { SeekTimestamp } from "./seek-timestamp";

/** Same heading the chat prompt asks for (prompts/chat/v1.ts), matched loosely. */
const GENERAL_RE = /^\s*#{1,4}\s*دانش\s*عمومی\s*:?\s*$/m;

export function splitGeneralKnowledge(content: string): { video: string; general: string | null } {
  const m = GENERAL_RE.exec(content);
  if (!m) return { video: content, general: null };
  return { video: content.slice(0, m.index).trim(), general: content.slice(m.index + m[0].length).trim() || null };
}

/** Inline markdown subset: **bold**, `code` and [mm:ss] timestamps (as seek chips). Never raw HTML. */
function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`|\[((?:\d{1,2}:)?\d{1,2}:\d{2})\]/g;
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyBase}-${k++}`;
    if (m[1] !== undefined) out.push(<strong key={key}>{m[1]}</strong>);
    else if (m[2] !== undefined)
      out.push(
        <code key={key} dir="ltr" className="rounded bg-surface-muted px-1 text-[0.9em]">
          {m[2]}
        </code>,
      );
    else {
      const [mm, ss, h] = m[3]!.split(":").reverse().map(Number);
      out.push(<SeekTimestamp key={key} ms={(((h ?? 0) * 60 + (ss ?? 0)) * 60 + (mm ?? 0)) * 1000} className="mx-0.5 align-middle" />);
    }
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Block markdown subset: paragraphs, headings (as bold lines) and bulleted/numbered lists. */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let para: string[] = [];
  const flushPara = () => {
    if (para.length) blocks.push(<p key={blocks.length}>{inline(para.join(" "), `p${blocks.length}`)}</p>);
    para = [];
  };
  const flushList = () => {
    if (!list) return;
    const Tag = list.ordered ? "ol" : "ul";
    const key = blocks.length;
    blocks.push(
      <Tag key={key} className={list.ordered ? "list-decimal ps-5" : "list-disc ps-5"}>
        {list.items.map((it, i) => (
          <li key={i} className="ps-1">
            {inline(it, `l${key}-${i}`)}
          </li>
        ))}
      </Tag>,
    );
    list = null;
  };

  for (const raw of text.split("\n")) {
    const line = raw.trim();
    const bullet = /^(?:[-*•]|(\d+)[.)])\s+(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!line) {
      flushPara();
      flushList();
    } else if (bullet) {
      flushPara();
      const ordered = bullet[1] !== undefined;
      if (list && list.ordered !== ordered) flushList();
      list ??= { ordered, items: [] };
      list.items.push(bullet[2]!);
    } else if (heading) {
      flushPara();
      flushList();
      blocks.push(
        <p key={blocks.length} className="font-semibold">
          {inline(heading[1]!, `h${blocks.length}`)}
        </p>,
      );
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();
  return <div className="flex flex-col gap-2">{blocks}</div>;
}

/** An assistant answer: what the video says, then general knowledge set apart. */
export function AnswerContent({ content }: { content: string }) {
  const { video, general } = splitGeneralKnowledge(content);
  return (
    <div className="flex flex-col gap-3">
      {video && <Markdown text={video} />}
      {general && (
        <div className="rounded-md border border-dashed border-border-strong bg-surface p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-caption font-semibold text-muted">
            <BookOpen className="size-3.5" aria-hidden />
            دانش عمومی — خارج از محتوای ویدیو
          </p>
          <Markdown text={general} />
        </div>
      )}
    </div>
  );
}
