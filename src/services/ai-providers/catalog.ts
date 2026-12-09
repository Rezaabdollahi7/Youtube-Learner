/**
 * The provider test cases as the UI shows them. Client-safe (no server imports); the runnable
 * definitions are in test-cases.ts and must cover exactly these ids.
 */
export const CASE_CATALOG = [
  { id: "connectivity", fa: "اتصال و فهرست مدل‌ها", hint: "آدرس در دسترس است، کلید پذیرفته می‌شود و مدل در فهرست /models هست.", standard: true },
  { id: "simple_en", fa: "پرسش سادهٔ انگلیسی", hint: "پاسخ کوتاه و درست به انگلیسی.", standard: true },
  { id: "persian", fa: "پرسش فارسی", hint: "پاسخ فارسی روان، با نیم‌فاصله و بدون نویسه‌های بیگانه.", standard: true },
  { id: "long_form", fa: "پاسخ طولانی", hint: "حدود ۹۰۰ واژه با بخش‌بندی: آیا پاسخ کامل می‌رسد یا نیمه‌کاره قطع می‌شود؟", standard: true },
  { id: "streaming", fa: "پاسخ جریانی (استریم)", hint: "متن تکه‌تکه می‌رسد؛ زمان رسیدن اولین تکه و تعداد تکه‌ها.", standard: true },
  { id: "analysis", fa: "تحلیل شبیه‌سازی‌شدهٔ ویدیو", hint: "همان تحلیل واقعی برنامه روی رونوشتی ساختگی: سه درخواست JSON ساخت‌یافته.", standard: true },
  { id: "chat", fa: "گفت‌وگوی آموزشی شبیه‌سازی‌شده", hint: "پرامپت واقعی دستیار، با پرسش پیگیری؛ پاسخ فارسی با ارجاع زمانی معتبر.", standard: true },
  { id: "invalid_model", fa: "رد کردن مدل ناموجود", hint: "درخواست با نام مدل ساختگی باید خطای روشن بدهد؛ اگر پاسخ دهد، سرویس مدل را بی‌صدا عوض می‌کند.", standard: false },
  { id: "timeout", fa: "مدیریت مهلت زمانی", hint: "درخواستی طولانی با مهلت ۲ ثانیه باید پس از حدود ۲ ثانیه با TIMEOUT تمام شود.", standard: false },
] as const;

export type CaseId = (typeof CASE_CATALOG)[number]["id"];
export const CASE_IDS = CASE_CATALOG.map((c) => c.id) as unknown as readonly [CaseId, ...CaseId[]];
export const STANDARD_CASE_IDS: CaseId[] = CASE_CATALOG.filter((c) => c.standard).map((c) => c.id);
