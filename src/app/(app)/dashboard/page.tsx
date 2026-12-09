import { ClipboardPaste, Library, Sparkles, Wand2 } from "lucide-react";
import type { Metadata } from "next";
import { UrlComposer } from "@/components/dashboard/url-composer";
import { VideoCard } from "@/components/dashboard/video-card";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { EmptyState } from "@/components/ui/state";
import { isAiConfigured } from "@/lib/ai";
import { requireUser } from "@/lib/auth/session";
import { toFaDigits } from "@/lib/utils/digits";
import { listUserVideos } from "@/services/video/list";

export const metadata: Metadata = { title: "داشبورد" };

const STEPS = [
  { icon: ClipboardPaste, title: "لینک را بچسبانید", text: "watch، youtu.be یا shorts" },
  { icon: Wand2, title: "تحلیل خودکار", text: "خلاصه، فصل‌ها و واژه‌ها" },
  { icon: Sparkles, title: "یاد بگیرید", text: "مرور، یادداشت و پرسش‌وپاسخ" },
];

export default async function DashboardPage() {
  const user = await requireUser();
  const [videos, aiReady] = await Promise.all([listUserVideos(user.id), Promise.resolve(isAiConfigured())]);
  const firstName = (user.name ?? "").split(" ")[0] || "دوست من";

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="hero-title" className="relative">
        <div className="flex items-center justify-between gap-3">
          <p className="text-body text-muted">سلام {firstName}،</p>
          <Badge tone={aiReady ? "success" : "warning"} dot>
            {aiReady ? "هوش مصنوعی آماده است" : "هوش مصنوعی پیکربندی نشده"}
          </Badge>
        </div>

        <Card className="mt-3 rounded-xl px-5 py-10 text-center shadow-md sm:px-10 sm:py-14">
          <h1 id="hero-title" className="font-display text-[1.875rem] leading-10 font-extrabold sm:text-display">
            کدام ویدیو را <span className="text-primary">یاد بگیریم</span>؟
          </h1>
          <p className="mx-auto mt-3 max-w-lg text-body-lg text-muted">
            لینک یک ویدیوی آموزشی انگلیسی را بگذارید؛ خلاصهٔ فارسی، فصل‌بندی و واژه‌های مهمش را آماده می‌کنیم.
          </p>
          <div className="mx-auto mt-8 max-w-2xl">
            <UrlComposer />
          </div>
        </Card>

        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="flex items-center gap-3 rounded-lg border border-border bg-surface px-4 py-3">
              <IconTile tone={i === 0 ? "primary" : i === 1 ? "accent" : "success"}>
                <Icon strokeWidth={1.75} />
              </IconTile>
              <span className="min-w-0">
                <span className="block text-body font-semibold">
                  {toFaDigits(i + 1)}. {title}
                </span>
                <span className="block truncate text-caption text-muted">{text}</span>
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="recent-title">
        <h2 id="recent-title" className="text-h2 font-bold">
          تحلیل‌های اخیر
        </h2>
        {videos.length === 0 ? (
          <Card className="mt-4">
            <EmptyState
              icon={Library}
              title="هنوز ویدیویی تحلیل نکرده‌اید"
              description="اولین لینک را در کادر بالا بگذارید. ویدیوهای تحلیل‌شده اینجا نمایش داده می‌شوند."
            />
          </Card>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {videos.map((item) => (
              <VideoCard key={item.id} item={item} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
