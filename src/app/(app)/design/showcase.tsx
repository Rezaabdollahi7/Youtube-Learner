"use client";

import { BookOpenText, Inbox, Languages, ListVideo, Plus, Search } from "lucide-react";
import { useState, type ReactNode } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, fieldA11y } from "@/components/ui/field";
import { IconTile } from "@/components/ui/icon-tile";
import { Input, Textarea } from "@/components/ui/input";
import { ProcessingStepper } from "@/components/ui/processing-stepper";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { Alert, EmptyState, ErrorState } from "@/components/ui/state";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs } from "@/components/ui/tabs";
import { Timestamp } from "@/components/ui/timestamp";

const SWATCHES = [
  ["--primary", "اصلی"],
  ["--primary-hover", "اصلی تیره"],
  ["--primary-soft", "اصلی ملایم"],
  ["--bg", "پس‌زمینه"],
  ["--surface", "سطح"],
  ["--border", "حاشیه"],
  ["--text", "متن"],
  ["--text-muted", "متن ثانویه"],
  ["--accent", "تأکید"],
  ["--success", "موفق"],
  ["--danger", "خطا"],
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardBody className="flex flex-col gap-5">{children}</CardBody>
    </Card>
  );
}

export function Showcase() {
  const [tab, setTab] = useState("overview");
  const [seeked, setSeeked] = useState<number>();

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="سیستم طراحی" description="همهٔ اجزای رابط کاربری در یک صفحه — برای بازبینی بصری (فقط محیط توسعه)." />

      <Section title="رنگ‌ها">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
          {SWATCHES.map(([v, label]) => (
            <div key={v} className="overflow-hidden rounded-md border border-border">
              <div className="h-14" style={{ background: `var(${v})` }} />
              <div className="px-2.5 py-2">
                <div className="text-caption font-semibold">{label}</div>
                <code dir="ltr" className="block text-start text-caption text-muted">
                  {v}
                </code>
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="تایپوگرافی">
        <p className="font-display text-display font-extrabold">نمایش — Rokh ExtraBold</p>
        <p className="font-display text-h1 font-bold">عنوان ۱ — Rokh Bold</p>
        <p className="text-h2 font-bold">عنوان ۲ — Peyda Bold</p>
        <p className="text-h3 font-semibold">عنوان ۳ — Peyda SemiBold</p>
        <p className="max-w-[68ch] text-body-lg">
          متن خواندنی — مدرس در این بخش توضیح می‌دهد که <bdi dir="ltr">useEffect</bdi> چگونه یک کامپوننت را با یک سیستم
          بیرونی همگام می‌کند و چرا تابع پاک‌سازی اهمیت دارد.
        </p>
        <p className="text-body">متن پیش‌فرض رابط کاربری — ۱۴ پیکسل.</p>
        <p className="text-caption text-muted">توضیح کوچک — ۱۲ پیکسل.</p>
        <p dir="ltr" className="text-start text-[15px] leading-[26px]">
          English reading text — the dependency array tells React when to re-run the effect.
        </p>
        <div className="flex flex-wrap gap-4 text-body-lg">
          {[300, 400, 500, 600, 700, 800, 900].map((w) => (
            <span key={w} style={{ fontWeight: w }}>
              پیدا {w}
            </span>
          ))}
        </div>
      </Section>

      <Section title="دکمه‌ها">
        <div className="flex flex-wrap items-center gap-3">
          <Button>اصلی</Button>
          <Button variant="secondary">ثانویه</Button>
          <Button variant="ghost">بی‌رنگ</Button>
          <Button variant="danger">حذف</Button>
          <Button variant="link">پیوند</Button>
          <Button loading>در حال ذخیره</Button>
          <Button disabled>غیرفعال</Button>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm">
            <Plus /> کوچک
          </Button>
          <Button size="md">متوسط</Button>
          <Button size="lg">بزرگ</Button>
          <Button size="icon" variant="secondary" aria-label="جستجو">
            <Search />
          </Button>
        </div>
      </Section>

      <Section title="فیلدها">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="d-name" label="نام">
            <Input {...fieldA11y("d-name")} placeholder="مثلاً سارا" />
          </Field>
          <Field id="d-search" label="جستجو در زیرنویس" hint="واژهٔ انگلیسی را تایپ کنید">
            <Input {...fieldA11y("d-search", undefined, true)} dir="ltr" className="text-start" leading={<Search />} placeholder="dependency" />
          </Field>
          <Field id="d-err" label="ایمیل" error="ایمیل معتبر نیست.">
            <Input {...fieldA11y("d-err", "x")} dir="ltr" className="text-start" defaultValue="sara@" />
          </Field>
          <Field id="d-note" label="یادداشت">
            <Textarea id="d-note" placeholder="نکته‌ای که می‌خواهید به خاطر بسپارید…" />
          </Field>
        </div>
      </Section>

      <Section title="نشان‌ها، زمان‌ها و وضعیت پردازش">
        <div className="flex flex-wrap items-center gap-2">
          <Badge>خنثی</Badge>
          <Badge tone="primary">مقدماتی</Badge>
          <Badge tone="warning">متوسط</Badge>
          <Badge tone="danger">پیشرفته</Badge>
          <Badge tone="success" dot>
            آماده
          </Badge>
          <StatusBadge status="ANALYZING" />
          <StatusBadge status="FAILED" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Timestamp ms={0} />
          <Timestamp ms={754_000} onSeek={setSeeked} />
          <Timestamp ms={3_754_000} onSeek={setSeeked} />
          {seeked !== undefined && <span className="text-caption text-muted">پرش به {seeked} میلی‌ثانیه</span>}
        </div>
        <div className="flex flex-col gap-4 overflow-x-auto">
          <ProcessingStepper status="PENDING" />
          <ProcessingStepper status="EXTRACTING_TRANSCRIPT" />
          <ProcessingStepper status="COMPLETED" />
          <ProcessingStepper status="FAILED" failedAt="EXTRACTING_TRANSCRIPT" />
        </div>
      </Section>

      <Section title="زبانه‌ها و کاشی آیکون">
        <Tabs
          aria-label="نمونه زبانه"
          value={tab}
          onChange={setTab}
          items={[
            { value: "overview", label: "مرور کلی", icon: <BookOpenText /> },
            { value: "timeline", label: "فصل‌ها", icon: <ListVideo /> },
            { value: "vocab", label: "واژه‌ها", icon: <Languages /> },
          ]}
        />
        <div className="flex gap-3">
          <IconTile>
            <ListVideo />
          </IconTile>
          <IconTile tone="accent">
            <Languages />
          </IconTile>
          <IconTile tone="success">
            <BookOpenText />
          </IconTile>
          <IconTile tone="neutral" size="lg">
            <Inbox />
          </IconTile>
        </div>
      </Section>

      <Section title="وضعیت‌ها">
        <Alert>رمز عبور اشتباه است.</Alert>
        <Alert tone="success">یادداشت ذخیره شد.</Alert>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <EmptyState icon={Inbox} title="یادداشتی ندارید" description="اولین نکته را بنویسید." />
          </Card>
          <Card>
            <ErrorState title="زیرنویس پیدا نشد" description="این ویدیو زیرنویس انگلیسی ندارد." action={<Button variant="secondary">تلاش دوباره</Button>} />
          </Card>
          <Card className="p-5">
            <Skeleton className="aspect-video w-full" />
            <SkeletonText className="mt-4" />
          </Card>
        </div>
      </Section>
    </div>
  );
}
