import type { Metadata } from "next";
import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = { title: "ورود" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string }> }) {
  const { callbackUrl } = await searchParams;
  return (
    <>
      <h1 className="font-display text-h1 font-bold">خوش برگشتید</h1>
      <p className="mt-1.5 mb-8 text-body text-muted">برای ادامهٔ یادگیری وارد حساب‌تان شوید.</p>
      <LoginForm callbackUrl={callbackUrl} />
    </>
  );
}
