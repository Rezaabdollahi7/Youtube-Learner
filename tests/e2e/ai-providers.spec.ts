import { expect, test } from "@playwright/test";

// Manager UI only: nothing here sends a request to an AI provider.
const KEY = "sk-e2e-never-shown-0123456789";

// Other specs expect "no AI configured": leave no provider behind, even if this test fails.
test.afterEach(async ({ request }) => {
  const res = await request.get("/api/ai-providers");
  if (!res.ok()) return;
  const { providers } = (await res.json()) as { providers: { id: string }[] };
  for (const p of providers) await request.delete(`/api/ai-providers/${p.id}`);
});

test("AI provider manager: add with an encrypted key, reorder, disable, delete", async ({ page }) => {
  await page.goto("/settings/ai");
  await expect(page.getByRole("heading", { level: 1, name: "ارائه‌دهندگان هوش مصنوعی" })).toBeVisible();
  await expect(page.getByText("هیچ ارائه‌دهندهٔ قابل‌استفاده‌ای وجود ندارد")).toBeVisible();

  // Add two providers: one from a preset with a stored key, one typed by hand.
  await page.getByRole("button", { name: "افزودن ارائه‌دهنده" }).click();
  await page.getByRole("button", { name: "TokenHarbor" }).click();
  await expect(page.getByLabel("آدرس پایه (Base URL)")).toHaveValue("https://tokenharbor.ai/v1");
  await page.getByLabel("ذخیره در پایگاه داده (رمزنگاری‌شده)").check();
  await page.getByLabel("کلید", { exact: true }).fill(KEY);
  await page.getByRole("button", { name: "افزودن", exact: true }).click();
  const cards = page.getByTestId("ai-provider");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("ذخیره‌شده در پایگاه داده (رمزنگاری‌شده)");

  await page.getByRole("button", { name: "افزودن ارائه‌دهنده" }).click();
  await page.getByLabel("نام", { exact: true }).fill("Local test");
  await page.getByLabel("نام مدل").fill("my-model");
  await page.getByLabel("آدرس پایه (Base URL)").fill("https://llm.example.test/v1/chat/completions");
  await page.getByLabel("خواندن از متغیر محیطی سرور").check();
  await page.getByLabel("نام متغیر محیطی").fill("LOCAL_TEST_API_KEY");
  await page.getByRole("button", { name: "افزودن", exact: true }).click();
  await expect(cards).toHaveCount(2);
  await expect(cards.nth(1)).toContainText("https://llm.example.test/v1");
  await expect(cards.nth(1)).toContainText("متغیر محیطی کلید روی سرور تنظیم نشده");

  // The key never reaches the browser, not even after a reload.
  await page.reload();
  expect(await page.content()).not.toContain(KEY);

  // The first is the default; make the second the default instead.
  await expect(cards.first()).toContainText("پیش‌فرض");
  await cards.nth(1).getByRole("button", { name: "پیش‌فرض کن" }).click();
  await expect(cards.first()).toContainText("Local test");

  await cards.first().getByRole("button", { name: "غیرفعال کن" }).click();
  await expect(cards.first().getByText("غیرفعال", { exact: true })).toBeVisible();

  page.once("dialog", (d) => void d.accept());
  await cards.first().getByRole("button", { name: "حذف" }).click();
  await expect(cards).toHaveCount(1);
});
