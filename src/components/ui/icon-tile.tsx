import { cva, type VariantProps } from "class-variance-authority";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";

const tile = cva("grid shrink-0 place-items-center rounded-md", {
  variants: {
    tone: {
      primary: "bg-primary-soft text-primary",
      accent: "bg-accent-soft text-accent-text",
      success: "bg-success-soft text-success",
      danger: "bg-danger-soft text-danger",
      neutral: "bg-surface-muted text-muted ring-1 ring-inset ring-border",
    },
    size: { md: "size-9 [&_svg]:size-[18px]", lg: "size-12 [&_svg]:size-6" },
  },
  defaultVariants: { tone: "primary", size: "md" },
});

export function IconTile({
  children,
  className,
  ...v
}: { children: ReactNode; className?: string } & VariantProps<typeof tile>) {
  return (
    <span aria-hidden className={cn(tile(v), className)}>
      {children}
    </span>
  );
}
