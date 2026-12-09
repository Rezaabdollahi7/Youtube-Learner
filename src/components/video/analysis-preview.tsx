import { BookOpenText, Layers, ListChecks, Sparkles } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { IconTile } from "@/components/ui/icon-tile";
import { Alert } from "@/components/ui/state";
import { Timestamp } from "@/components/ui/timestamp";
import { overviewSchema, takeawaysSchema } from "@/lib/validation/analysis";
import { toFaDigits } from "@/lib/utils/digits";

const LEVEL_FA = { BEGINNER: "مقدماتی", INTERMEDIATE: "متوسط", ADVANCED: "پیشرفته" } as const;

interface Props {
  overview: unknown;
  takeaways: unknown;
  counts: { segments: number; chapters: number; vocabulary: number };
}

/**
 * Read-only summary of a completed analysis. The full learning workspace (player, timeline,
 * vocabulary, transcript, notes, chat) is Phase 4; this shows the stored results as they are.
 */
/** Says where the transcript came from when it is not the normal automatic source. */
export function TranscriptSourceNote({ source }: { source: string | null }) {
  if (source === "supadata-mock")
    return (
      <Alert tone="warning">
        این تحلیل با پاسخ‌های <strong>آزمایشی</strong> سرویس زیرنویس (حالت توسعه) ساخته شده و ربطی به محتوای واقعی این ویدیو ندارد.
      </Alert>
    );
  if (source?.startsWith("upload:"))
    return <Alert tone="primary">این تحلیل بر پایهٔ فایل زیرنویسی است که کاربر بارگذاری کرده، نه زیرنویس دریافت‌شده از یوتیوب.</Alert>;
  return null;
}

export function AnalysisPreview({ overview, takeaways, counts }: Props) {
  const o = overviewSchema.safeParse(overview);
  const t = takeawaysSchema.safeParse(takeaways);
  if (!o.success) return null;
  const stats = [
    { icon: Layers, label: "فصل", value: counts.chapters },
    { icon: BookOpenText, label: "واژه و اصطلاح", value: counts.vocabulary },
    { icon: ListChecks, label: "بخش زیرنویس", value: counts.segments },
  ];

  return (
    <Card className="flex flex-col gap-5 p-5 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="primary">{LEVEL_FA[o.data.level]}</Badge>
        <Badge tone="warning">
          <Sparkles className="size-3.5" aria-hidden />
          ارزش یادگیری {toFaDigits(o.data.learningValue.score)} از {toFaDigits(5)}
        </Badge>
      </div>
      <div>
        <h2 className="text-h3 font-semibold">{o.data.mainTopicFa}</h2>
        <p className="mt-2 text-body text-muted">{o.data.descriptionFa}</p>
        <p className="mt-3 text-body">
          <span className="font-medium">هدف یادگیری: </span>
          {o.data.objectiveFa}
        </p>
      </div>

      <dl className="grid grid-cols-3 gap-3">
        {stats.map(({ icon: Icon, label, value }) => (
          <div key={label} className="flex flex-col items-start gap-2 rounded-md border border-border p-3">
            <IconTile tone="neutral">
              <Icon />
            </IconTile>
            <dt className="text-caption text-muted">{label}</dt>
            <dd className="font-display text-h3 font-bold tabular-nums">{toFaDigits(value)}</dd>
          </div>
        ))}
      </dl>

      {t.success && t.data.length > 0 && (
        <div>
          <h3 className="text-body font-semibold">نکته‌های کلیدی</h3>
          <ul className="mt-2 flex flex-col gap-2">
            {t.data.map((k, i) => (
              <li key={i} className="flex items-start gap-2 text-body">
                {k.startMs !== undefined && <Timestamp ms={k.startMs} className="mt-0.5 shrink-0" />}
                <span>{k.textFa}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
