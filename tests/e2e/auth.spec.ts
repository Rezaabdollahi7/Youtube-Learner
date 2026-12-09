import { expect, test } from "@playwright/test";
import { OWNER } from "./env";

test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("protected pages redirect to login", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login\?callbackUrl=/);
  });

  test("a wrong password shows a generic error", async ({ page }) => {
    await page.goto("/login");
    await page.fill("#email", OWNER.email);
    await page.fill("#password", "not-the-password");
    await page.getByRole("button", { name: "ورود" }).click();
    await expect(page.getByText("ایمیل یا رمز عبور اشتباه است.")).toBeVisible();
  });

  test("registration is closed once the owner exists", async ({ page }) => {
    await page.goto("/register");
    await expect(page.getByRole("heading", { name: "ثبت‌نام بسته است" })).toBeVisible();
    await expect(page.locator("form")).toHaveCount(0);
  });
});

test("the dashboard lists the owner's videos with their status", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page.locator("#video-url")).toBeVisible();
  await expect(page.locator('a[href^="/videos/c"]')).toHaveCount(3);
});

test("an invalid URL is rejected inline", async ({ page }) => {
  await page.goto("/dashboard");
  await page.fill("#video-url", "https://example.com/watch?v=nope");
  await page.locator("#video-url").blur(); // validated on leaving the field…
  await expect(page.locator("#video-url-error")).toBeVisible();
  await page.fill("#video-url", "https://youtu.be/dQw4w9WgXcQ"); // …then as you type
  await expect(page.locator("#video-url-error")).toBeHidden();
  await page.fill("#video-url", "not a url");
  await page.locator("#video-url").press("Enter");
  await expect(page.locator("#video-url-error")).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard$/);
});
