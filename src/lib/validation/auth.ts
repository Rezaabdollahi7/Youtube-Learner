import { z } from "zod";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "ایمیل را وارد کنید.")
  .max(254)
  .pipe(z.email("ایمیل معتبر نیست."));

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "رمز عبور را وارد کنید.").max(128),
});

export const passwordSchema = z
  .string()
  .min(8, "رمز عبور باید حداقل ۸ کاراکتر باشد.")
  .max(128, "رمز عبور طولانی است.")
  .regex(/[A-Za-z]/, "رمز عبور باید حداقل یک حرف انگلیسی داشته باشد.")
  .regex(/[0-9۰-۹]/, "رمز عبور باید حداقل یک عدد داشته باشد.");

export const registerSchema = z.object({
  name: z.string().trim().min(2, "نام باید حداقل ۲ حرف باشد.").max(60, "نام طولانی است."),
  email,
  password: passwordSchema,
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
