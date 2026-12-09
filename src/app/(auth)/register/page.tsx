import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "ثبت‌نام" };

export default function RegisterPage() {
  return (
    <>
      <h1 className="font-display text-h1 font-bold">ساخت حساب</h1>
      <p className="mt-1.5 mb-8 text-body text-muted">رایگان است و کمتر از یک دقیقه طول می‌کشد.</p>
      <RegisterForm />
    </>
  );
}
