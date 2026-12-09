import { Library } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { VideoCard } from "@/components/dashboard/video-card";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/state";
import { requireUser } from "@/lib/auth/session";
import { toFaDigits } from "@/lib/utils/digits";
import { listUserVideos } from "@/services/video/list";

export const metadata: Metadata = { title: "ویدیوهای من" };

export default async function VideosPage() {
  const user = await requireUser();
  const videos = await listUserVideos(user.id, 60);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="ویدیوهای من"
        description={videos.length ? `${toFaDigits(videos.length)} ویدیو` : "تاریخچهٔ ویدیوهایی که تحلیل کرده‌اید"}
      />
      {videos.length === 0 ? (
        <Card>
          <EmptyState
            icon={Library}
            title="تاریخچه خالی است"
            description="بعد از تحلیل اولین ویدیو، اینجا می‌توانید به آن برگردید."
            action={
              <Button asChild>
                <Link href="/dashboard">افزودن ویدیو</Link>
              </Button>
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {videos.map((item) => (
            <VideoCard key={item.id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
