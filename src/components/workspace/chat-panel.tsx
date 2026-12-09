"use client";

import { ArrowUp, MessageCircleQuestion, Square, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/state";
import { cn } from "@/lib/utils/cn";
import { AnswerContent } from "./chat-content";
import { usePlayer } from "./player-context";
import type { ChatState } from "./use-chat";

const SUGGESTIONS = [
  "این ویدیو را در سه جمله برایم خلاصه کن.",
  "همین قسمتی که الان پخش می‌شود را ساده‌تر توضیح بده.",
  "مهم‌ترین چیزی که باید از این ویدیو یاد بگیرم چیست؟",
  "از واژه‌ها و اصطلاح‌های این ویدیو از من سؤال بپرس.",
];

export function ChatPanel({ chat, className }: { chat: ChatState; className?: string }) {
  const player = usePlayer();
  const inputId = useId(); // the panel can be mounted twice (rail + mobile sheet)
  const [draft, setDraft] = useState("");
  const scroller = useRef<HTMLDivElement>(null);
  /** Follow new text only while the reader is at the bottom; scrolling up to re-read stops it. */
  const atBottom = useRef(true);
  const empty = chat.messages.length === 0 && chat.streaming === null;

  useEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [chat.messages.length, chat.streaming]);

  const submit = async (text = draft) => {
    if (!text.trim() || chat.busy) return;
    setDraft("");
    atBottom.current = true;
    const ok = await chat.send(text, player.getCurrentMs());
    if (!ok) setDraft(text); // keep the question so it can be retried
  };

  return (
    <section aria-label="گفتگو با ویدیو" className={cn("flex min-h-0 flex-col", className)}>
      <header className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div>
          <h2 className="text-body-lg font-semibold">پرسش از ویدیو</h2>
          <p className="text-caption text-muted">پاسخ‌ها از محتوای ویدیو و با زمان دقیق</p>
        </div>
        {chat.messages.length > 0 && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="پاک کردن گفتگو"
            disabled={chat.busy}
            onClick={() => window.confirm("همهٔ پیام‌های این گفتگو پاک شود؟") && void chat.clear()}
          >
            <Trash2 />
          </Button>
        )}
      </header>

      <div
        ref={scroller}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48;
        }}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4"
        aria-live="polite"
      >
        {empty ? (
          <div className="flex flex-1 flex-col justify-end gap-3">
            <div className="flex flex-col items-center gap-2 py-4 text-center">
              <span className="grid size-10 place-items-center rounded-md bg-primary-soft text-primary">
                <MessageCircleQuestion className="size-5" aria-hidden />
              </span>
              <p className="text-body text-muted">هر سؤالی دربارهٔ این ویدیو دارید بپرسید. می‌توانید به زمان هم اشاره کنید، مثلاً «دقیقهٔ ۲ چه گفت؟»</p>
            </div>
            <ul className="flex flex-col gap-2">
              {SUGGESTIONS.map((s) => (
                <li key={s}>
                  <button
                    type="button"
                    onClick={() => void submit(s)}
                    className="w-full rounded-md border border-border px-3 py-2.5 text-start text-body transition-colors hover:border-primary/50 hover:bg-primary-soft"
                  >
                    {s}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            {chat.messages.map((m) =>
              m.role === "user" ? (
                <p key={m.id} dir="auto" className="max-w-[85%] self-start whitespace-pre-wrap rounded-lg rounded-ss-sm bg-primary px-3.5 py-2.5 text-body text-on-primary">
                  {m.content}
                </p>
              ) : (
                <div key={m.id} className="max-w-[95%] self-end rounded-lg rounded-se-sm bg-surface-muted px-3.5 py-3 text-body leading-7">
                  <AnswerContent content={m.content} />
                </div>
              ),
            )}
            {chat.streaming !== null && (
              <div className="max-w-[95%] self-end rounded-lg rounded-se-sm bg-surface-muted px-3.5 py-3 text-body leading-7">
                {chat.streaming ? (
                  <AnswerContent content={chat.streaming} />
                ) : (
                  <span className="inline-flex gap-1" aria-label="در حال نوشتن پاسخ">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className="size-1.5 animate-pulse-soft rounded-full bg-muted" style={{ animationDelay: `${i * 160}ms` }} />
                    ))}
                  </span>
                )}
              </div>
            )}
          </>
        )}
        {chat.error && <Alert>{chat.error}</Alert>}
      </div>

      <form
        className="border-t border-border p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <div className="flex items-end gap-2 rounded-lg border border-border bg-surface p-1.5 ps-3 transition-colors focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/25">
          <label htmlFor={inputId} className="sr-only">
            سؤال شما
          </label>
          <textarea
            id={inputId}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            rows={1}
            maxLength={2000}
            dir="auto"
            placeholder="سؤالتان را بنویسید…"
            className="max-h-36 min-h-9 flex-1 resize-none bg-transparent py-1.5 text-body outline-none [field-sizing:content] focus-visible:shadow-none"
          />
          {chat.busy ? (
            <Button type="button" size="icon" variant="secondary" className="rounded-full" aria-label="توقف پاسخ" onClick={chat.stop}>
              <Square className="fill-current" />
            </Button>
          ) : (
            <Button type="submit" size="icon" className="rounded-full" aria-label="ارسال" disabled={!draft.trim()}>
              <ArrowUp />
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}
