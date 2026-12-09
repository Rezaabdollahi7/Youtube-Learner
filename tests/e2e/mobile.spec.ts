import { expect, test } from "@playwright/test";
import { fakeYouTube, seeks } from "./fake-youtube";

test.beforeEach(async ({ context }) => {
  await fakeYouTube(context);
});

test("mobile workspace: sticky player, chat sheet, seeking from the sheet closes it", async ({ page }) => {
  await page.route("**/api/videos/*/chat", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const now = new Date().toISOString();
    const content = "پاسخ آزمایشی با زمان [02:30].";
    const events = [
      { type: "start", userMessage: { id: "u", role: "user", content: "سؤال", citations: [], createdAt: now } },
      { type: "done", message: { id: "a", role: "assistant", content, citations: [], createdAt: now } },
    ];
    await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: events.map((e) => JSON.stringify(e)).join("\n") + "\n" });
  });
  await page.goto("/dashboard");
  await page.getByRole("link", { name: /چگونه هر چیزی را سریع‌تر یاد بگیریم/ }).first().click();
  await expect(page.getByTestId("fake-player")).toBeVisible();

  // The player stays pinned while the page scrolls.
  await page.getByRole("tab", { name: "متن کامل" }).click();
  await page.mouse.wheel(0, 800);
  await page.waitForTimeout(300);
  const box = await page.getByTestId("fake-player").boundingBox();
  expect(box && box.y >= 0 && box.y < 120).toBeTruthy();

  // No sideways scrolling on any tab.
  for (const tab of ["خلاصه", "فصل‌ها", "واژه‌ها", "متن کامل", "یادداشت‌ها"]) {
    await page.getByRole("tab", { name: tab }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }

  // Chat opens as a bottom sheet.
  await page.getByRole("button", { name: "پرسش از ویدیو" }).click();
  const sheet = page.getByRole("dialog", { name: "پرسش از ویدیو" });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("textbox").fill("سؤال");
  await sheet.getByRole("textbox").press("Enter");
  await sheet.getByRole("button", { name: "پخش از 2:30" }).click();
  await expect.poll(async () => (await seeks(page)).at(-1)).toBe(150);
  await expect(sheet).toBeHidden(); // closed so the video is visible

  // Reopen: history is kept; Escape closes.
  await page.getByRole("button", { name: "پرسش از ویدیو" }).click();
  await expect(sheet.getByText("پاسخ آزمایشی با زمان")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});
