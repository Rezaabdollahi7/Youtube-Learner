import { ChevronLeft, Clock, ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { Card } from "@/components/ui/card";
import { TranscriptSourceNote } from "@/components/video/transcript-source-note";
import { WORKSPACE_TABS } from "@/components/workspace/labels";
import { Workspace } from "@/components/workspace/workspace";
import { WorkspaceHeader } from "@/components/workspace/workspace-header";
import { AnalysisStatusPanel } from "@/components/video/analysis-status-panel";
import { requireUser } from "@/lib/auth/session";
import { prisma } from "@/lib/db/prisma";
import { AppError, messageFa, RETRYABLE_ANALYSIS_ERRORS } from "@/lib/errors";
import { formatTimestamp } from "@/lib/utils/digits";
import { videoIdParam } from "@/lib/validation/video";
import { canUploadSubtitles, getUserVideo, touchUserVideo } from "@/services/video/access";
import { loadWorkspace } from "@/services/workspace/load";

type Params = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string | string[] }> };

const load = cache(async (rawId: string) => {
  const user = await requireUser();
  const id = videoIdParam.safeParse(rawId);
  if (!id.success) notFound();
  try {
    return { user, video: await getUserVideo(prisma, user.id, id.data) };
  } catch (err) {
    if (err instanceof AppError && err.code === "NOT_FOUND") notFound();
    throw err;
  }
});

export async function generateMetadata({ params }: Pick<Params, "params">): Promise<Metadata> {
  const { video } = await load((await params).id);
  return { title: (video.analysis?.overview as { titleFa?: string } | null)?.titleFa ?? video.title };
}

export default async function VideoPage({ params, searchParams }: Params) {
  const { user, video } = await load((await params).id);
  await touchUserVideo(prisma, user.id, video.id);
  const a = video.analysis;
  const titleFa = (a?.overview as { titleFa?: string } | null)?.titleFa;

  if (a?.status === "COMPLETED") {
    const data = await loadWorkspace(prisma, user.id, video);
    const tab = (await searchParams).tab;
    const initialTab = WORKSPACE_TABS.find((t) => t === tab) ?? "overview";
    return <Workspace key={video.id} data={data} initialTab={initialTab} header={<WorkspaceHeader data={data} />} />;
  }

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="مسیر" className="flex items-center gap-1.5 text-caption text-muted">
        <Link href="/videos" className="hover:text-text">
          ویدیوهای من
        </Link>
        <ChevronLeft className="size-3.5" aria-hidden />
        <span dir="auto" className="max-w-[40ch] truncate text-text">
          {titleFa ?? video.title}
        </span>
      </nav>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card className="overflow-hidden">
          <div className="aspect-video bg-surface-muted">
            {video.thumbnailUrl && (
              // eslint-disable-next-line @next/next/no-img-element -- remote YouTube thumbnail
              <img src={video.thumbnailUrl} alt="" className="size-full object-cover" />
            )}
          </div>
          <div className="flex flex-col gap-2 p-5">
            {titleFa && <h1 className="font-display text-h2 font-bold">{titleFa}</h1>}
            <p dir="ltr" className={titleFa ? "text-start text-body text-muted" : "text-start font-display text-h2 font-bold"}>
              {video.title}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption text-muted">
              {video.channelTitle && <span dir="ltr">{video.channelTitle}</span>}
              {video.durationSec ? (
                <span className="inline-flex items-center gap-1">
                  <Clock className="size-3.5" aria-hidden />
                  <span dir="ltr" className="tabular-nums">
                    {formatTimestamp(video.durationSec * 1000)}
                  </span>
                </span>
              ) : null}
              <a
                href={`https://www.youtube.com/watch?v=${video.youtubeId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-primary-text hover:underline"
              >
                مشاهده در یوتیوب
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </div>
          </div>
        </Card>

        <div className="flex flex-col gap-4">
          <TranscriptSourceNote source={video.transcriptSource} />
          <AnalysisStatusPanel
              videoId={video.id}
              initial={{
                status: a?.status ?? "PENDING",
                progress: a?.progress ?? 0,
                errorCode: a?.errorCode ?? null,
                errorMessage: a?.errorCode ? messageFa(a.errorCode) : null,
                failedStep: a?.failedStep ?? null,
                retryable: a?.status === "FAILED" && RETRYABLE_ANALYSIS_ERRORS.has(a.errorCode ?? ""),
                canUploadSubtitles: canUploadSubtitles(a),
              }}
            />
        </div>
      </div>
    </div>
  );
}
