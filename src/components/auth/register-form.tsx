"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { registerAction } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Field, fieldA11y } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/state";
import { registerSchema, type RegisterInput } from "@/lib/validation/auth";
import { PasswordInput } from "./password-input";

export function RegisterForm() {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string>();
  const { register, handleSubmit, setError, formState: { errors } } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: "", email: "", password: "" },
  });

  const onSubmit = handleSubmit((values) => {
    setFormError(undefined);
    startTransition(async () => {
      const res = await registerAction(values);
      if (res && !res.ok) {
        setFormError(res.error);
        for (const [k, msg] of Object.entries(res.fieldErrors ?? {})) setError(k as keyof RegisterInput, { message: msg });
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError && <Alert>{formError}</Alert>}
      <Field id="name" label="نام" error={errors.name?.message}>
        <Input {...fieldA11y("name", errors.name?.message)} {...register("name")} autoComplete="name" placeholder="مثلاً سارا" />
      </Field>
      <Field id="email" label="ایمیل" error={errors.email?.message}>
        <Input {...fieldA11y("email", errors.email?.message)} {...register("email")} type="email" dir="ltr" className="text-start" autoComplete="email" placeholder="you@example.com" />
      </Field>
      <Field id="password" label="رمز عبور" hint="حداقل ۸ کاراکتر، شامل حرف انگلیسی و عدد" error={errors.password?.message}>
        <PasswordInput {...fieldA11y("password", errors.password?.message, true)} {...register("password")} autoComplete="new-password" />
      </Field>
      <Button type="submit" size="lg" loading={pending} className="mt-2">
        ساخت حساب
      </Button>
      <p className="text-center text-body text-muted">
        حساب دارید؟{" "}
        <Link href="/login" className="font-medium text-primary-text hover:underline">
          وارد شوید
        </Link>
      </p>
    </form>
  );
}
