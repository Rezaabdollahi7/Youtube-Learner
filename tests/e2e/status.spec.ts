import { expect, test } from "@playwright/test";

test("a failed analysis explains why and offers the subtitle upload", async ({ page }) => {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: /A video without captions/ }).first().click();
  await expect(page.getByRole("heading", { name: "وضعیت تحلیل" })).toBeVisible();
  await expect(page.getByRole("alert").first()).toBeVisible();
  await expect(page.getByText("بارگذاری زیرنویس انگلیسی")).toBeVisible();
  // A non-subtitle file is refused in the browser before upload.
  await page.locator('input[type=file]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
  await expect(page.getByText("فقط فایل‌های")).toBeVisible();
});

test("a job stuck in the queue points at the worker", async ({ page }) => {
  await page.clock.install();
  await page.goto("/dashboard");
  await page.getByRole("link", { name: /A video waiting in the queue/ }).first().click();
  await expect(page.getByRole("progressbar", { name: "پیشرفت تحلیل" })).toBeVisible();
  await expect(page.getByText("npm run worker")).toHaveCount(0);
  await page.clock.fastForward(31_000);
  await expect(page.getByText("npm run worker")).toBeVisible();
});
