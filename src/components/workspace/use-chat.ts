"use client";

import { useCallback, useRef, useState } from "react";
import { messageFa } from "@/lib/errors";
import type { ChatEvent, ChatMessageDto } from "@/services/chat/answer";

export interface ChatState {
  messages: ChatMessageDto[];
  /** Text of the answer being streamed, or null. */
  streaming: string | null;
  busy: boolean;
  error: string | null;
  send: (text: string, currentMs: number | null) => Promise<boolean>;
  stop: () => void;
  clear: () => Promise<void>;
}

/** Chat with the video: posts a question and reads the NDJSON event stream. */
export function useChat(videoId: string, initial: ChatMessageDto[]): ChatState {
  const [messages, setMessages] = useState(initial);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const send = useCallback(
    async (text: string, currentMs: number | null) => {
      const message = text.trim();
      if (!message || abort.current) return false;
      const controller = new AbortController();
      abort.current = controller;
      setBusy(true);
      setError(null);
      let ok = false;
      let started = false;
      try {
        const res = await fetch(`/api/videos/${videoId}/chat`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ message, currentMs }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
          setError(json?.error?.message ?? messageFa("PROCESSING_FAILED"));
          return false;
        }
        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        let answer = "";
        let finished = false;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          let nl: number;
          while ((nl = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, nl);
            buffer = buffer.slice(nl + 1);
            if (!line.trim()) continue;
            const e = JSON.parse(line) as ChatEvent;
            if (e.type === "start") {
              ok = true;
              started = true;
              setMessages((m) => [...m, e.userMessage]);
              setStreaming("");
            } else if (e.type === "delta") {
              answer += e.text;
              setStreaming(answer);
            } else if (e.type === "done") {
              finished = true;
              setMessages((m) => [...m, e.message]);
              setStreaming(null);
            } else {
              finished = true;
              ok = false;
              // The server removed the question; take it out here too so a retry is clean.
              setMessages((m) => (m.at(-1)?.role === "user" ? m.slice(0, -1) : m));
              setStreaming(null);
              setError(messageFa(e.code));
            }
          }
        }
        if (!finished) {
          // The stream ended without "done" (server restarted, proxy cut it): the server drops
          // an unanswered question, so drop it here too.
          ok = false;
          if (started) setMessages((m) => (m.at(-1)?.role === "user" ? m.slice(0, -1) : m));
          setStreaming(null);
          setError("پاسخ کامل دریافت نشد. دوباره امتحان کنید.");
        }
      } catch (err) {
        setStreaming(null);
        // Stopped or disconnected before the answer was saved: the server removes the question.
        if (started) setMessages((m) => (m.at(-1)?.role === "user" ? m.slice(0, -1) : m));
        if ((err as Error).name !== "AbortError") setError("اتصال قطع شد. دوباره امتحان کنید.");
        ok = false;
      } finally {
        abort.current = null;
        setBusy(false);
      }
      return ok;
    },
    [videoId],
  );

  const stop = useCallback(() => abort.current?.abort(), []);

  const clear = useCallback(async () => {
    const res = await fetch(`/api/videos/${videoId}/chat`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) {
      setMessages([]);
      setError(null);
    } else setError("پاک کردن گفتگو ممکن نشد.");
  }, [videoId]);

  return { messages, streaming, busy, error, send, stop, clear };
}
