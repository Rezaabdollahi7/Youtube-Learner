"use client";

import { Clock, NotebookPen, Pencil, Trash2 } from "lucide-react";
import { useState, useTransition, type Dispatch, type SetStateAction } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Alert, EmptyState } from "@/components/ui/state";
import { formatTimestamp } from "@/lib/utils/digits";
import type { NoteDto } from "@/services/notes/notes";
import { useCurrentMs, usePlayer } from "./player-context";
import { SeekTimestamp } from "./seek-timestamp";

const sortNotes = (notes: NoteDto[]) =>
  [...notes].sort((a, b) => (a.timestampMs ?? Infinity) - (b.timestampMs ?? Infinity) || a.createdAt.localeCompare(b.createdAt));

async function send(url: string, method: string, body?: unknown): Promise<{ note?: NoteDto; error?: string }> {
  try {
    const res = await fetch(url, { method, headers: body ? { "content-type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined });
    if (res.ok) return res.status === 204 ? {} : ((await res.json()) as { note: NoteDto });
    const json = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    return { error: json?.error?.message ?? "ذخیره نشد. دوباره امتحان کنید." };
  } catch {
    return { error: "اتصال برقرار نشد. دوباره امتحان کنید." };
  }
}

export function NotesTab({
  videoId,
  notes,
  onChange,
}: {
  videoId: string;
  notes: NoteDto[];
  onChange: Dispatch<SetStateAction<NoteDto[]>>;
}) {
  const currentMs = useCurrentMs(1000); // for the label only
  const { getCurrentMs } = usePlayer();
  const [draft, setDraft] = useState("");
  const [anchor, setAnchor] = useState(true);
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const base = `/api/videos/${videoId}/notes`;

  const add = () =>
    startTransition(async () => {
      const content = draft.trim();
      if (!content) return;
      setError(undefined);
      const r = await send(base, "POST", { content, timestampMs: anchor ? getCurrentMs() : null });
      if (r.note) {
        onChange((all) => sortNotes([...all, r.note!]));
        setDraft("");
      } else setError(r.error);
    });

  const save = () =>
    startTransition(async () => {
      if (!editing || !editing.content.trim()) return;
      const r = await send(`${base}/${editing.id}`, "PATCH", { content: editing.content.trim() });
      if (r.note) {
        onChange((all) => sortNotes(all.map((n) => (n.id === r.note!.id ? r.note! : n))));
        setEditing(null);
      } else setError(r.error);
    });

  const remove = (id: string) =>
    startTransition(async () => {
      if (!window.confirm("این یادداشت حذف شود؟")) return;
      const r = await send(`${base}/${id}`, "DELETE");
      if (r.error) setError(r.error);
      else onChange((all) => all.filter((n) => n.id !== id));
    });

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
        <label htmlFor="note-draft" className="text-body font-medium">
          یادداشت تازه
        </label>
        <Textarea
          id="note-draft"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) add();
          }}
          rows={3}
          maxLength={5000}
          dir="auto"
          placeholder="نکته‌ای که می‌خواهید به خاطر بسپارید…"
        />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex cursor-pointer items-center gap-2 text-body text-muted">
            <input type="checkbox" checked={anchor} onChange={(e) => setAnchor(e.target.checked)} className="size-4 accent-[var(--primary)]" />
            <Clock className="size-4" aria-hidden />
            پیوست به زمان فعلی
            <span dir="ltr" className="tabular-nums text-text">
              {formatTimestamp(currentMs)}
            </span>
          </label>
          <Button onClick={add} loading={pending && !editing} disabled={!draft.trim()}>
            ذخیرهٔ یادداشت
          </Button>
        </div>
      </div>

      {error && <Alert>{error}</Alert>}

      {notes.length === 0 ? (
        <EmptyState icon={NotebookPen} title="هنوز یادداشتی ندارید" description="هنگام تماشا، نکته‌ها را اینجا بنویسید؛ با زمان ویدیو ذخیره می‌شوند." />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {notes.map((n) => (
            <li key={n.id} className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4">
              <div className="flex items-center justify-between gap-2">
                {n.timestampMs !== null ? <SeekTimestamp ms={n.timestampMs} /> : <span className="text-caption text-subtle">بدون زمان</span>}
                <div className="flex gap-1">
                  <Button variant="ghost" size="icon-sm" aria-label="ویرایش یادداشت" onClick={() => setEditing({ id: n.id, content: n.content })}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon-sm" aria-label="حذف یادداشت" onClick={() => remove(n.id)}>
                    <Trash2 />
                  </Button>
                </div>
              </div>
              {editing?.id === n.id ? (
                <div className="flex flex-col gap-2">
                  <Textarea
                    aria-label="ویرایش یادداشت"
                    value={editing.content}
                    onChange={(e) => setEditing({ id: n.id, content: e.target.value })}
                    rows={3}
                    maxLength={5000}
                    dir="auto"
                    autoFocus
                  />
                  <div className="flex gap-2">
                    <Button size="sm" onClick={save} loading={pending} disabled={!editing.content.trim()}>
                      ذخیره
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      انصراف
                    </Button>
                  </div>
                </div>
              ) : (
                <p dir="auto" className="whitespace-pre-wrap text-body-lg leading-8">
                  {n.content}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
