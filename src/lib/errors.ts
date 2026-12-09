/**
 * Application error codes shared by the API, the pipeline and the UI. Each code has a
 * Persian message for users; `detail` (English, never shown raw to users) is for logs.
 */
export const ERROR_MESSAGES_FA = {
  UNAUTHENTICATED: "برای ادامه وارد حساب‌تان شوید.",
  INVALID_INPUT: "درخواست معتبر نیست.",
  INVALID_URL: "لینک یوتیوب معتبر نیست.",
  NOT_FOUND: "پیدا نشد.",
  RATE_LIMITED: "درخواست‌ها زیاد است. کمی بعد دوباره امتحان کنید.",
  QUOTA_EXCEEDED: "به سقف تحلیل روزانه رسیده‌اید. فردا دوباره امتحان کنید.",
  VIDEO_NOT_FOUND: "این ویدیو پیدا نشد. شاید حذف شده یا لینک اشتباه است.",
  VIDEO_PRIVATE: "این ویدیو خصوصی است یا اجازهٔ نمایش خارج از یوتیوب را ندارد.",
  VIDEO_LIVE: "پخش زنده پشتیبانی نمی‌شود. بعد از پایان پخش دوباره امتحان کنید.",
  VIDEO_TOO_LONG: "این ویدیو طولانی‌تر از حد مجاز است.",
  METADATA_UNAVAILABLE: "اطلاعات ویدیو از یوتیوب دریافت نشد. کمی بعد دوباره امتحان کنید.",
  TRANSCRIPT_SOURCE_NOT_CONFIGURED: "دریافت زیرنویس هنوز پیکربندی نشده است. پس از فعال شدن، دوباره امتحان کنید.",
  NO_TRANSCRIPT: "این ویدیو زیرنویس انگلیسی ندارد و فعلاً قابل تحلیل نیست.",
  AI_NOT_CONFIGURED: "سرویس هوش مصنوعی پیکربندی نشده است.",
  PROCESSING_FAILED: "پردازش ویدیو با خطا روبه‌رو شد. دوباره امتحان کنید.",
  NOT_RETRYABLE: "این تحلیل قابل تکرار نیست.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES_FA;

/** Codes for which a user-triggered retry can plausibly succeed. */
export const RETRYABLE_ANALYSIS_ERRORS: ReadonlySet<string> = new Set<ErrorCode>([
  "METADATA_UNAVAILABLE",
  "TRANSCRIPT_SOURCE_NOT_CONFIGURED",
  "AI_NOT_CONFIGURED",
  "PROCESSING_FAILED",
  "VIDEO_LIVE",
]);

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  /** Transient failure: the job queue may retry automatically. */
  readonly transient: boolean;
  readonly detail?: string;

  constructor(code: ErrorCode, opts: { status?: number; transient?: boolean; detail?: string; cause?: unknown } = {}) {
    super(opts.detail ?? code, { cause: opts.cause });
    this.name = "AppError";
    this.code = code;
    this.status = opts.status ?? 400;
    this.transient = opts.transient ?? false;
    this.detail = opts.detail;
  }
}

export function messageFa(code: string | null | undefined): string {
  return (code && ERROR_MESSAGES_FA[code as ErrorCode]) || ERROR_MESSAGES_FA.PROCESSING_FAILED;
}
