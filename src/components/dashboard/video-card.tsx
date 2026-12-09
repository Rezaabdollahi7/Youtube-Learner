import Link from "next/link";
import { StatusBadge } from "@/components/ui/status-badge";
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
        <span className="absolute start-2 top-2">{video.analysis && <StatusBadge status={video.analysis.status} />}</span>
      </div>
      <div className="flex flex-col gap-1 p-3.5">
        {overview?.titleFa && <p className="line-clamp-1 text-body font-semibold">{overview.titleFa}</p>}
        <p dir="ltr" className="line-clamp-2 text-start text-caption text-muted">
          {video.title}
        </p>
      </div>
    </Link>
  );
}
