"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { loginAction } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Field, fieldA11y } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/state";
import { loginSchema, type LoginInput } from "@/lib/validation/auth";
import { PasswordInput } from "./password-input";

export function LoginForm({ callbackUrl }: { callbackUrl?: string }) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string>();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(undefined);
    startTransition(async () => {
      const res = await loginAction(values, callbackUrl);
      if (res && !res.ok) {
        setFormError(res.error);
        for (const [k, msg] of Object.entries(res.fieldErrors ?? {})) setError(k as keyof LoginInput, { message: msg });
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError && <Alert>{formError}</Alert>}
      <Field id="email" label="ایمیل" error={errors.email?.message}>
        <Input {...fieldA11y("email", errors.email?.message)} {...register("email")} type="email" dir="ltr" className="text-start" autoComplete="email" placeholder="you@example.com" />
      </Field>
      <Field id="password" label="رمز عبور" error={errors.password?.message}>
        <PasswordInput {...fieldA11y("password", errors.password?.message)} {...register("password")} autoComplete="current-password" />
      </Field>
      <Button type="submit" size="lg" loading={pending} className="mt-2">
        ورود
      </Button>
      <p className="text-center text-body text-muted">
        حساب ندارید؟{" "}
        <Link href="/register" className="font-medium text-primary-text hover:underline">
          ثبت‌نام کنید
        </Link>
      </p>
    </form>
  );
}
