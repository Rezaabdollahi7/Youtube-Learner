import { cn } from "@/lib/utils/cn";

/** Wordmark: a play-triangle inside a speech bubble — "a video you can talk to". */
export function Logo({ className, withText = true }: { className?: string; withText?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span className="grid size-8 place-items-center rounded-md bg-primary text-on-primary" aria-hidden>
        <svg viewBox="0 0 24 24" className="size-[18px]" fill="none">
          <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H11l-4.2 3.2c-.5.4-1.3 0-1.3-.6V17h0A1.5 1.5 0 0 1 4 15.5v-9Z" fill="currentColor" fillOpacity=".22" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path d="M10.2 8.4v5.2c0 .4.4.6.7.4l4.1-2.6c.3-.2.3-.6 0-.8l-4.1-2.6c-.3-.2-.7 0-.7.4Z" fill="currentColor" />
        </svg>
      </span>
      {withText && (
        <span className="font-display text-h3 font-bold leading-none tracking-tight">
          یوتیوب‌<span className="text-primary">لرنر</span>
        </span>
      )}
    </span>
  );
}
