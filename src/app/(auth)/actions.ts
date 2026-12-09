"use server";

import { Prisma } from "@prisma/client";
import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { signIn, signOut } from "@/lib/auth";
import { hashPassword } from "@/lib/auth/password";
import { rateLimit } from "@/lib/auth/rate-limit";
import { registrationOpen } from "@/lib/auth/registration";
import { prisma } from "@/lib/db/prisma";
import { loginSchema, registerSchema } from "@/lib/validation/auth";

export type AuthActionResult = { ok: false; error: string; fieldErrors?: Record<string, string> } | undefined;

const GENERIC_LOGIN_ERROR = "ایمیل یا رمز عبور اشتباه است.";
const TOO_MANY = "تلاش‌های زیادی انجام شد. چند دقیقه بعد دوباره امتحان کنید.";
const REGISTRATION_CLOSED = "ثبت‌نام بسته است. این برنامه فقط یک حساب (حساب مالک) دارد.";

async function clientIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const key = String(i.path[0] ?? "form");
    out[key] ??= i.message;
  }
  return out;
}

/** Calls Auth.js signIn; a successful sign-in throws NEXT_REDIRECT, which must propagate. */
async function signInOrError(email: string, password: string, redirectTo: string): Promise<AuthActionResult> {
  try {
    await signIn("credentials", { email, password, redirectTo });
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: GENERIC_LOGIN_ERROR };
    throw err;
  }
}

/** Only same-origin paths are allowed as post-login targets (prevents open redirects). */
async function safeRedirect(target: unknown): Promise<string> {
  if (typeof target !== "string" || !target) return "/dashboard";
  if (target.startsWith("/") && !target.startsWith("//") && !target.startsWith("/\\")) return target;
  try {
    const url = new URL(target);
    const host = (await headers()).get("host");
    if (host && url.host === host) return `${url.pathname}${url.search}`;
  } catch {
    /* not a URL */
  }
  return "/dashboard";
}

export async function loginAction(input: unknown, callbackUrl?: string): Promise<AuthActionResult> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "لطفاً فرم را کامل کنید.", fieldErrors: fieldErrors(parsed.error.issues) };

  const ip = await clientIp();
  const byIp = rateLimit(`login:ip:${ip}`, 30, 10 * 60_000);
  const byEmail = rateLimit(`login:email:${parsed.data.email}`, 8, 10 * 60_000);
  if (!byIp.ok || !byEmail.ok) return { ok: false, error: TOO_MANY };

  return signInOrError(parsed.data.email, parsed.data.password, await safeRedirect(callbackUrl));
}

export async function registerAction(input: unknown): Promise<AuthActionResult> {
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "لطفاً خطاهای فرم را برطرف کنید.", fieldErrors: fieldErrors(parsed.error.issues) };

  const ip = await clientIp();
  if (!rateLimit(`register:ip:${ip}`, 10, 60 * 60_000).ok) return { ok: false, error: TOO_MANY };

  if (!(await registrationOpen(prisma))) return { ok: false, error: REGISTRATION_CLOSED };

  const { name, email, password } = parsed.data;
  try {
    await prisma.user.create({ data: { name, email, passwordHash: await hashPassword(password) } });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, error: "با این ایمیل قبلاً حساب ساخته شده است.", fieldErrors: { email: "این ایمیل قبلاً ثبت شده است." } };
    }
    throw err;
  }
  return signInOrError(email, password, "/dashboard");
}

export async function logoutAction() {
  await signOut({ redirectTo: "/login" });
}
