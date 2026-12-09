import Link from "next/link";
import { LiveStatusBadge } from "@/components/video/live-status-badge";
import { messageFa } from "@/lib/errors";
import { formatTimestamp } from "@/lib/utils/digits";
import type { UserVideoListItem } from "@/services/video/list";

export function VideoCard({ item }: { item: UserVideoListItem }) {
  const { video } = item;
  const overview = video.analysis?.overview as { titleFa?: string } | null | undefined;
  return (
    <Link
      href={`/videos/${video.id}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-border bg-surface transition-colors hover:border-border-strong"
    >
      <div className="relative aspect-video bg-surface-muted">
        {video.thumbnailUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- remote YouTube thumbnail, sized by container
          <img src={video.thumbnailUrl} alt="" className="size-full object-cover" loading="lazy" />
        )}
        {video.analysis && (
          <span className="absolute start-2 top-2 rounded-full bg-surface shadow-sm">
            <LiveStatusBadge
              videoId={video.id}
              initial={{
                status: video.analysis.status,
                progress: 0,
                errorCode: video.analysis.errorCode,
                errorMessage: video.analysis.errorCode ? messageFa(video.analysis.errorCode) : null,
                failedStep: null,
                retryable: false,
                canUploadSubtitles: false,
              }}
            />
          </span>
        )}
        {video.durationSec ? (
          <span dir="ltr" className="absolute end-2 bottom-2 rounded-sm bg-ink-900/80 px-1.5 text-caption font-medium tabular-nums text-white">
            {formatTimestamp(video.durationSec * 1000)}
          </span>
        ) : null}
      </div>
      <div className="flex flex-col gap-1 p-3.5">
        {overview?.titleFa && <p className="line-clamp-1 text-body font-semibold">{overview.titleFa}</p>}
        <p dir="ltr" className="line-clamp-2 text-start text-caption text-muted">
          {video.title}
        </p>
        {video.channelTitle && (
          <p dir="ltr" className="truncate text-start text-caption text-subtle">
            {video.channelTitle}
          </p>
        )}
      </div>
    </Link>
  );
}
