import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { RegisterForm } from "@/components/auth/register-form";
import { Alert } from "@/components/ui/state";
import { registrationOpen } from "@/lib/auth/registration";
import { prisma } from "@/lib/db/prisma";

export const metadata: Metadata = { title: "ثبت‌نام" };

export default async function RegisterPage() {
  await connection(); // depends on the database at request time, never prerendered
  if (!(await registrationOpen(prisma))) {
    return (
      <>
        <h1 className="font-display text-h1 font-bold">ثبت‌نام بسته است</h1>
        <Alert tone="primary" className="mt-4 mb-6">
          یوتیوب‌لرنر ابزاری شخصی است و حساب مالک آن قبلاً ساخته شده است. برای ساخت حساب دیگر، در سرور{" "}
          <code dir="ltr">ALLOW_REGISTRATION=&quot;true&quot;</code> را تنظیم کنید.
        </Alert>
        <Link href="/login" className="font-medium text-primary-text hover:underline">
          رفتن به صفحهٔ ورود
        </Link>
      </>
    );
  }
  return (
    <>
      <h1 className="font-display text-h1 font-bold">ساخت حساب</h1>
      <p className="mt-1.5 mb-8 text-body text-muted">حساب مالک این برنامه را بسازید. پس از آن ثبت‌نام بسته می‌شود.</p>
      <RegisterForm />
    </>
  );
}
