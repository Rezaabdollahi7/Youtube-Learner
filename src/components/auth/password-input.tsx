"use client";

import { Eye, EyeOff } from "lucide-react";
import { forwardRef, useState } from "react";
import { Input, type InputProps } from "@/components/ui/input";

export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, "type" | "trailing">>(
  function PasswordInput(props, ref) {
    const [visible, setVisible] = useState(false);
    return (
      <Input
        ref={ref}
        type={visible ? "text" : "password"}
        dir="ltr"
        className="text-start"
        trailing={
          <button
            type="button"
            onClick={() => setVisible((v) => !v)}
            className="grid size-8 place-items-center rounded-sm text-subtle hover:text-text"
            aria-label={visible ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
            aria-pressed={visible}
          >
            {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
          </button>
        }
        {...props}
      />
    );
  },
);
