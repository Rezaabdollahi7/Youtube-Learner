"use client";

import { BookA, FileText, ListTree, MessageCircle, NotebookPen, Sparkles, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/utils/cn";
import type { NoteDto } from "@/services/notes/notes";
import type { WorkspaceData } from "@/services/workspace/load";
import { ChatPanel } from "./chat-panel";
import type { WorkspaceTab } from "./labels";
import { NotesTab } from "./notes-tab";
import { OverviewTab } from "./overview-tab";
import { PlayerProvider } from "./player-context";
import { TimelineTab } from "./timeline-tab";
import { TranscriptTab } from "./transcript-tab";
import { useChat } from "./use-chat";
import { VideoPlayer } from "./video-player";
import { VocabularyTab } from "./vocabulary-tab";

const TAB_ITEMS = [
  { value: "overview", label: "خلاصه", icon: <Sparkles /> },
  { value: "timeline", label: "فصل‌ها", icon: <ListTree /> },
  { value: "vocabulary", label: "واژه‌ها", icon: <BookA /> },
  { value: "transcript", label: "متن کامل", icon: <FileText /> },
  { value: "notes", label: "یادداشت‌ها", icon: <NotebookPen /> },
];

/**
 * The learning workspace for a completed analysis: player, study tabs, and the chat rail
 * (a side column on large screens, a bottom sheet on small ones).
 */
export function Workspace({ data, initialTab, header }: { data: WorkspaceData; initialTab: WorkspaceTab; header: React.ReactNode }) {
  const [tab, setTab] = useState<WorkspaceTab>(initialTab);
  const [notes, setNotes] = useState<NoteDto[]>(data.notes);
  const chat = useChat(data.video.id, data.messages);
  const [sheetOpen, setSheetOpen] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const closeSheet = useCallback(() => setSheetOpen(false), []);

  const changeTab = (value: string) => {
    setTab(value as WorkspaceTab);
    const url = new URL(window.location.href);
    if (value === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", value);
    window.history.replaceState(null, "", url);
  };

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (sheetOpen && !d.open) d.showModal();
    if (!sheetOpen && d.open) d.close();
  }, [sheetOpen]);

  return (
    // A seek from the mobile chat sheet closes it, so the video it jumped to is visible.
    <PlayerProvider onSeek={closeSheet}>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(320px,380px)] xl:gap-8">
        <div className="flex min-w-0 flex-col gap-5">
          {header}
          <div className="sticky top-14 z-20 -mx-4 bg-bg px-4 pb-2 sm:-mx-6 sm:px-6 lg:static lg:mx-0 lg:px-0 lg:pb-0">
            <VideoPlayer youtubeId={data.video.youtubeId} title={data.video.title} />
          </div>

          <Tabs
            aria-label="بخش‌های یادگیری"
            idBase="ws"
            items={TAB_ITEMS}
            value={tab}
            onChange={changeTab}
            className="self-start"
          />
          <div role="tabpanel" id={`ws-panel-${tab}`} aria-labelledby={`ws-tab-${tab}`} className="min-w-0 pb-10">
            {tab === "overview" && <OverviewTab data={data} />}
            {tab === "timeline" && <TimelineTab chapters={data.chapters} />}
            {tab === "vocabulary" && <VocabularyTab items={data.vocabulary} />}
            {tab === "transcript" && <TranscriptTab segments={data.segments} chapters={data.chapters} vocabulary={data.vocabulary} />}
            {tab === "notes" && <NotesTab videoId={data.video.id} notes={notes} onChange={setNotes} />}
          </div>
        </div>

        {/* Chat rail: end side (left in RTL), full viewport height, on large screens. */}
        <aside className="hidden lg:block">
          <div className="sticky top-6 h-[calc(100dvh-3rem)] overflow-hidden rounded-lg border border-border bg-surface">
            <ChatPanel chat={chat} className="h-full" />
          </div>
        </aside>
      </div>

      {/* Small screens: chat as a bottom sheet. */}
      <button
        type="button"
        onClick={() => setSheetOpen(true)}
        className="fixed end-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 inline-flex h-12 items-center gap-2 rounded-full bg-primary px-4 font-medium text-on-primary shadow-lg lg:hidden"
      >
        <MessageCircle className="size-5" aria-hidden />
        پرسش از ویدیو
      </button>
      <dialog
        ref={dialog}
        onClose={() => setSheetOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setSheetOpen(false)}
        aria-label="پرسش از ویدیو"
        className={cn(
          "fixed inset-x-0 top-auto bottom-0 m-0 h-[88dvh] max-h-none w-full max-w-none rounded-t-xl border border-border bg-surface p-0 text-text shadow-xl backdrop:bg-ink-900/40 lg:hidden",
        )}
      >
        {sheetOpen && (
          <div className="flex h-full flex-col">
            <div className="flex justify-end px-2 pt-2">
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label="بستن"
                className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-muted"
              >
                <X className="size-5" aria-hidden />
              </button>
            </div>
            <ChatPanel chat={chat} className="min-h-0 flex-1" />
          </div>
        )}
      </dialog>
    </PlayerProvider>
  );
}
