/**
 * Application error codes shared by the API, the pipeline and the UI. Each code has a
 * Persian message for users; `detail` (English, never shown raw to users) is for logs.
 */
export const ERROR_MESSAGES_FA = {
  UNAUTHENTICATED: "برای ادامه وارد حساب‌تان شوید.",
  INVALID_INPUT: "درخواست معتبر نیست.",
  INVALID_URL: "لینک یوتیوب معتبر نیست.",
  NOT_FOUND: "پیدا نشد.",
  FORBIDDEN: "این بخش فقط در دسترس مالک برنامه است.",
  RATE_LIMITED: "درخواست‌ها زیاد است. کمی بعد دوباره امتحان کنید.",
  QUOTA_EXCEEDED: "به سقف تحلیل روزانه رسیده‌اید. فردا دوباره امتحان کنید.",
  VIDEO_NOT_FOUND: "این ویدیو پیدا نشد. شاید حذف شده یا لینک اشتباه است.",
  VIDEO_PRIVATE: "این ویدیو خصوصی است یا اجازهٔ نمایش خارج از یوتیوب را ندارد.",
  VIDEO_LIVE: "پخش زنده پشتیبانی نمی‌شود. بعد از پایان پخش دوباره امتحان کنید.",
  VIDEO_TOO_LONG: "این ویدیو طولانی‌تر از حد مجاز است.",
  METADATA_UNAVAILABLE: "اطلاعات ویدیو از یوتیوب دریافت نشد. کمی بعد دوباره امتحان کنید.",
  TRANSCRIPT_SOURCE_NOT_CONFIGURED: "دریافت خودکار زیرنویس پیکربندی نشده است. می‌توانید فایل زیرنویس انگلیسی (SRT یا VTT) را بارگذاری کنید.",
  NO_TRANSCRIPT: "زیرنویسی برای این ویدیو پیدا نشد. می‌توانید فایل زیرنویس انگلیسی (SRT یا VTT) را بارگذاری کنید.",
  NON_ENGLISH_TRANSCRIPT: "زیرنویس این ویدیو انگلیسی نیست. فعلاً فقط ویدیوهای انگلیسی پشتیبانی می‌شوند.",
  TRANSCRIPT_TOO_SHORT: "زیرنویس این ویدیو برای تحلیل خیلی کوتاه است.",
  TRANSCRIPT_SERVICE_BUSY: "سرویس زیرنویس موقتاً در دسترس نیست. کمی بعد دوباره امتحان کنید.",
  TRANSCRIPT_SERVICE_ERROR: "سرویس زیرنویس پاسخ معتبری نداد. دوباره امتحان کنید یا فایل زیرنویس را بارگذاری کنید.",
  TRANSCRIPT_QUOTA_EXCEEDED: "سهمیهٔ سرویس زیرنویس تمام شده است. می‌توانید فایل زیرنویس را بارگذاری کنید.",
  INVALID_SUBTITLE_FILE: "فایل زیرنویس معتبر نیست.",
  SUBTITLE_FILE_TOO_LARGE: "حجم فایل زیرنویس بیشتر از حد مجاز است.",
  UPLOAD_NOT_ALLOWED: "برای این ویدیو در حال حاضر نمی‌توان زیرنویس بارگذاری کرد.",
  AI_NOT_CONFIGURED: "سرویس هوش مصنوعی پیکربندی نشده یا کلید آن نامعتبر است. بخش «تنظیمات › ارائه‌دهندگان هوش مصنوعی» را بررسی کنید.",
  AI_SERVICE_BUSY: "سرویس هوش مصنوعی موقتاً در دسترس نیست. کمی بعد دوباره امتحان کنید.",
  PROCESSING_FAILED: "پردازش ویدیو با خطا روبه‌رو شد. دوباره امتحان کنید.",
  NOT_RETRYABLE: "این تحلیل قابل تکرار نیست.",
  ANALYSIS_NOT_READY: "تحلیل این ویدیو هنوز آماده نیست.",
} as const;

export type ErrorCode = keyof typeof ERROR_MESSAGES_FA;

/** Codes for which a user-triggered retry can plausibly succeed. */
export const RETRYABLE_ANALYSIS_ERRORS: ReadonlySet<string> = new Set<ErrorCode>([
  "METADATA_UNAVAILABLE",
  "TRANSCRIPT_SOURCE_NOT_CONFIGURED",
  "TRANSCRIPT_SERVICE_BUSY",
  "TRANSCRIPT_SERVICE_ERROR",
  "TRANSCRIPT_QUOTA_EXCEEDED",
  "AI_NOT_CONFIGURED",
  "AI_SERVICE_BUSY",
  "PROCESSING_FAILED",
  "VIDEO_LIVE",
]);

/** Failures after which the user may supply their own subtitle file instead. */
export const SUBTITLE_UPLOAD_ERRORS: ReadonlySet<string> = new Set<ErrorCode>([
  "NO_TRANSCRIPT",
  "TRANSCRIPT_SOURCE_NOT_CONFIGURED",
  "TRANSCRIPT_SERVICE_ERROR",
  "TRANSCRIPT_QUOTA_EXCEEDED",
  "TRANSCRIPT_SERVICE_BUSY",
  "NON_ENGLISH_TRANSCRIPT",
  "TRANSCRIPT_TOO_SHORT",
]);

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  /** Transient failure: the job queue may retry automatically. */
  readonly transient: boolean;
  readonly detail?: string;
  /** User-facing specifics (Persian), e.g. subtitle validation problems with line numbers. */
  readonly issues?: string[];

  constructor(
    code: ErrorCode,
    opts: { status?: number; transient?: boolean; detail?: string; issues?: string[]; cause?: unknown } = {},
  ) {
    super(opts.detail ?? code, { cause: opts.cause });
    this.name = "AppError";
    this.code = code;
    this.status = opts.status ?? 400;
    this.transient = opts.transient ?? false;
    this.detail = opts.detail;
    this.issues = opts.issues;
  }
}

export function messageFa(code: string | null | undefined): string {
  return (code && ERROR_MESSAGES_FA[code as ErrorCode]) || ERROR_MESSAGES_FA.PROCESSING_FAILED;
}
