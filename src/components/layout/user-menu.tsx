"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { ChevronsUpDown, LogOut } from "lucide-react";
import { useTransition } from "react";
import { logoutAction } from "@/app/(auth)/actions";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/utils/cn";

export function UserMenu({ name, email, compact }: { name: string; email: string; compact?: boolean }) {
  const [pending, startTransition] = useTransition();
  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        className={cn(
          "flex items-center gap-2.5 rounded-md text-start transition-colors hover:bg-surface-muted",
          compact ? "flex-col gap-0.5 px-3 py-1.5 text-caption text-muted" : "w-full border border-border p-2",
        )}
        aria-label="منوی حساب کاربری"
      >
        <Avatar name={name} className={compact ? "size-6 text-caption" : undefined} />
        {compact ? (
          <span>حساب</span>
        ) : (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-semibold">{name}</span>
              <span dir="ltr" className="block truncate text-end text-caption text-muted">
                {email}
              </span>
            </span>
            <ChevronsUpDown className="size-4 text-subtle" aria-hidden />
          </>
        )}
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          side="top"
          sideOffset={8}
          className="z-50 min-w-52 rounded-md border border-border bg-surface p-1 shadow-md"
        >
          {/* Called directly: a <form> inside the menu would unmount before submitting. */}
          <Dropdown.Item
            disabled={pending}
            onSelect={() => startTransition(() => logoutAction())}
            className="flex w-full cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body text-danger outline-none data-[highlighted]:bg-danger-soft"
          >
            <LogOut className="size-4 rtl:-scale-x-100" aria-hidden />
            خروج از حساب
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
