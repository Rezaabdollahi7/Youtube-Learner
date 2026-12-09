import { BookOpenText, Languages, ListVideo } from "lucide-react";
import { Logo } from "@/components/ui/logo";

const POINTS = [
  { icon: ListVideo, title: "بفهمید", text: "خلاصهٔ فارسی و فصل‌بندی ویدیو، با زمان دقیق هر بخش." },
  { icon: BookOpenText, title: "یاد بگیرید", text: "از دستیار هوشمند دربارهٔ همان ویدیو سؤال بپرسید." },
  { icon: Languages, title: "زبان‌تان را تقویت کنید", text: "واژه‌ها و اصطلاحات مهم ویدیو، با معنی و مثال." },
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <main className="flex flex-col px-5 py-8 sm:px-10">
        <Logo />
        <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center py-10">{children}</div>
      </main>

      <aside className="relative hidden overflow-hidden bg-primary p-12 text-on-primary lg:flex lg:flex-col lg:justify-center">
        {/* single faint radial wash — the only gradient allowed (DESIGN-SYSTEM.md §6) */}
        <div aria-hidden className="absolute inset-0 bg-[radial-gradient(60%_50%_at_30%_20%,rgb(255_255_255/.16),transparent)]" />
        <div className="relative max-w-md">
          <p className="inline-flex h-7 items-center gap-2 rounded-full bg-white/12 px-3 text-caption font-medium ring-1 ring-inset ring-white/20">
            <span className="size-1.5 rounded-full bg-accent" aria-hidden />
            دستیار یادگیری شما
          </p>
          <h2 className="mt-5 font-display text-display font-extrabold">
            ویدیوی انگلیسی،
            <br />
            یادگیری فارسی.
          </h2>
          <ul className="mt-10 flex flex-col gap-6">
            {POINTS.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-md bg-white/12 ring-1 ring-inset ring-white/20" aria-hidden>
                  <Icon className="size-5" strokeWidth={1.75} />
                </span>
                <span>
                  <span className="block text-body-lg font-semibold">{title}</span>
                  <span className="block text-body text-white/80">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
