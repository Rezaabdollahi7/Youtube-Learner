import { AlertTriangle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils/cn";
import { IconTile } from "./icon-tile";

interface StateProps {
  icon?: LucideIcon;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: StateProps) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      {Icon && (
        <IconTile size="lg" tone="neutral">
          <Icon strokeWidth={1.75} />
        </IconTile>
      )}
      <h3 className="mt-4 text-h3 font-semibold">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-body text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({ icon: Icon = AlertTriangle, title, description, action, className }: StateProps) {
  return (
    <div role="alert" className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      <IconTile size="lg" tone="danger">
        <Icon strokeWidth={1.75} />
      </IconTile>
      <h3 className="mt-4 text-h3 font-semibold">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-body text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Alert({
  tone = "danger",
  children,
  className,
}: {
  tone?: "danger" | "success" | "primary" | "warning";
  children: ReactNode;
  className?: string;
}) {
  const tones = {
    danger: "bg-danger-soft text-danger",
    success: "bg-success-soft text-success",
    primary: "bg-primary-soft text-primary-text",
    warning: "bg-accent-soft text-accent-text",
  } as const;
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("rounded-md px-3.5 py-2.5 text-body", tones[tone], className)}>
      {children}
    </div>
  );
}
