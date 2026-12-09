"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/ui/logo";
import { cn } from "@/lib/utils/cn";
import { isActive, NAV_ITEMS } from "./nav-items";
import { UserMenu } from "./user-menu";

export function MobileTopBar() {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center border-b border-border bg-surface/85 px-4 backdrop-blur lg:hidden">
      <Link href="/dashboard" aria-label="یوتیوب‌لرنر — داشبورد">
        <Logo />
      </Link>
    </header>
  );
}

export function MobileBottomNav({ user }: { user: { name: string; email: string } }) {
  const pathname = usePathname();
  return (
    <nav
      aria-label="منوی اصلی"
      className="fixed inset-x-0 bottom-0 z-30 flex items-stretch justify-around border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 py-2 text-caption font-medium",
              active ? "text-primary-text" : "text-muted",
            )}
          >
            <Icon className="size-5" strokeWidth={active ? 2 : 1.75} aria-hidden />
            {label}
          </Link>
        );
      })}
      <div className="flex flex-1 items-center justify-center">
        <UserMenu name={user.name} email={user.email} compact />
      </div>
    </nav>
  );
}
