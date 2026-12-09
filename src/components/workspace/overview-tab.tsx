import { Lightbulb, Quote, Target } from "lucide-react";
import type { WorkspaceData } from "@/services/workspace/load";
import { SeekTimestamp } from "./seek-timestamp";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-h3 font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function TimedList({ items }: { items: { textFa: string; startMs?: number }[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {items.map((item, i) => (
        <li key={i} className="flex items-start gap-2.5 text-body-lg leading-8">
          {item.startMs !== undefined ? (
            <SeekTimestamp ms={item.startMs} className="mt-1 shrink-0" />
          ) : (
            <span aria-hidden className="mt-3.5 size-1.5 shrink-0 rounded-full bg-primary" />
          )}
          <span>{item.textFa}</span>
        </li>
      ))}
    </ul>
  );
}

export function OverviewTab({ data }: { data: WorkspaceData }) {
  const { overview: o, summary: s, takeaways } = data;
  return (
    <div className="flex flex-col gap-8">
      {o && (
        <div className="flex flex-col gap-4">
          <p className="text-body-lg leading-8 text-muted">{o.descriptionFa}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex gap-3 rounded-md border border-border p-4">
              <Target className="mt-1 size-4 shrink-0 text-primary" aria-hidden />
              <div>
                <p className="text-caption font-medium text-muted">هدف یادگیری</p>
                <p className="mt-1 text-body">{o.objectiveFa}</p>
              </div>
            </div>
            <div className="flex gap-3 rounded-md border border-border p-4">
              <Lightbulb className="mt-1 size-4 shrink-0 text-accent-text" aria-hidden />
              <div>
                <p className="text-caption font-medium text-muted">ارزش یادگیری</p>
                <p className="mt-1 text-body">{o.learningValue.reasonFa}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      {s && s.mainIdeas.length > 0 && (
        <Section title="ایده‌های اصلی">
          <TimedList items={s.mainIdeas} />
        </Section>
      )}

      {s && s.concepts.length > 0 && (
        <Section title="مفاهیم مهم">
          <dl className="grid gap-3 sm:grid-cols-2">
            {s.concepts.map((c, i) => (
              <div key={i} className="flex flex-col gap-1.5 rounded-md border border-border p-4">
                <dt className="flex items-center justify-between gap-2">
                  <span dir="ltr" className="font-semibold">
                    {c.termEn}
                  </span>
                  {c.startMs !== undefined && <SeekTimestamp ms={c.startMs} />}
                </dt>
                <dd className="text-body leading-7 text-muted">{c.explanationFa}</dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      {s && s.examples.length > 0 && (
        <Section title="مثال‌های ویدیو">
          <TimedList items={s.examples} />
        </Section>
      )}

      {takeaways.length > 0 && (
        <Section title="نکته‌های کلیدی">
          <TimedList items={takeaways} />
        </Section>
      )}

      {s && (
        <Section title="جمع‌بندی">
          <blockquote className="flex gap-3 rounded-md bg-surface-muted p-4 text-body-lg leading-8">
            <Quote className="mt-1.5 size-4 shrink-0 text-subtle rtl:-scale-x-100" aria-hidden />
            <p>{s.conclusionFa}</p>
          </blockquote>
        </Section>
      )}
    </div>
  );
}
