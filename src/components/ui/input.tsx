import { forwardRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/utils/cn";

const fieldBase =
  "w-full rounded-md border border-border bg-surface text-text shadow-sm placeholder:text-subtle " +
  "transition-[border-color,box-shadow] duration-[120ms] hover:border-border-strong " +
  "focus:border-primary focus:shadow-focus focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 " +
  "aria-[invalid=true]:border-danger aria-[invalid=true]:focus:shadow-[0_0_0_3px_rgb(217_58_58/.2)]";

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  leading?: ReactNode;
  trailing?: ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className, leading, trailing, ...props },
  ref,
) {
  if (!leading && !trailing) return <input ref={ref} className={cn(fieldBase, "h-10 px-3", className)} {...props} />;
  return (
    <div className="relative">
      {leading && (
        <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-subtle [&_svg]:size-4">
          {leading}
        </span>
      )}
      <input
        ref={ref}
        className={cn(fieldBase, "h-10 px-3", leading && "ps-9", trailing && "pe-10", className)}
        {...props}
      />
      {trailing && <span className="absolute inset-y-0 end-1.5 flex items-center">{trailing}</span>}
    </div>
  );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(
  function Textarea({ className, ...props }, ref) {
    return <textarea ref={ref} className={cn(fieldBase, "min-h-24 px-3 py-2.5 leading-6", className)} {...props} />;
  },
);
