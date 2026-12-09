import { BookA, ChevronLeft, Clock, ExternalLink, ListTree } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { TranscriptSourceNote } from "@/components/video/transcript-source-note";
import { formatTimestamp, toFaDigits } from "@/lib/utils/digits";
import type { WorkspaceData } from "@/services/workspace/load";
import { LEVEL_FA } from "./labels";

export function WorkspaceHeader({ data }: { data: WorkspaceData }) {
  const { video, overview } = data;
  return (
    <header className="flex flex-col gap-3">
      <nav aria-label="مسیر" className="flex items-center gap-1.5 text-caption text-muted">
        <Link href="/videos" className="hover:text-text">
          ویدیوهای من
        </Link>
        <ChevronLeft className="size-3.5" aria-hidden />
        <span className="max-w-[40ch] truncate text-text">{overview?.titleFa ?? video.title}</span>
      </nav>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-h2 font-bold sm:text-h1">{overview?.titleFa ?? video.title}</h1>
        {overview && (
          <p dir="ltr" className="text-start text-body text-muted">
            {video.title}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-caption text-muted">
        {overview && <Badge tone="primary">{LEVEL_FA[overview.level]}</Badge>}
        {video.channelTitle && <span dir="ltr">{video.channelTitle}</span>}
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5" aria-hidden />
          <span dir="ltr" className="tabular-nums">
            {formatTimestamp(video.durationMs)}
          </span>
        </span>
        <span className="inline-flex items-center gap-1">
          <ListTree className="size-3.5" aria-hidden />
          {toFaDigits(data.chapters.length)} فصل
        </span>
        <span className="inline-flex items-center gap-1">
          <BookA className="size-3.5" aria-hidden />
          {toFaDigits(data.vocabulary.length)} واژه و اصطلاح
        </span>
        <a
          href={`https://www.youtube.com/watch?v=${video.youtubeId}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-primary-text hover:underline"
        >
          یوتیوب
          <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </div>
      <TranscriptSourceNote source={video.transcriptSource} />
    </header>
  );
}
