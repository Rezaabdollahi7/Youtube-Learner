"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/lib/utils/cn";
import { isActive, NAV_ITEMS } from "./nav-items";
import { UserMenu } from "./user-menu";

export function Sidebar({ user }: { user: { name: string; email: string } }) {
  const pathname = usePathname();
  return (
    <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-e border-border bg-surface px-4 py-5 lg:flex">
      <Link href="/dashboard" className="px-2" aria-label="یوتیوب‌لرنر — داشبورد">
        <Logo />
      </Link>
      <nav aria-label="منوی اصلی" className="mt-8 flex flex-col gap-1">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = isActive(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-10 items-center gap-3 rounded-md px-3 text-body font-medium transition-colors",
                active ? "bg-primary-soft text-primary-text" : "text-muted hover:bg-surface-muted hover:text-text",
              )}
            >
              <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="mt-auto">
        <UserMenu name={user.name} email={user.email} />
      </div>
    </aside>
  );
}
