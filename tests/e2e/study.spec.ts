import { expect, test, type Page, type Route } from "@playwright/test";
import { fakeYouTube, seeks } from "./fake-youtube";

const TITLE_FA = "چگونه هر چیزی را سریع‌تر یاد بگیریم";

async function openLesson(page: Page, tab?: string) {
  await page.goto("/dashboard");
  await page.getByRole("link", { name: new RegExp(TITLE_FA) }).first().click();
  await page.waitForURL(/\/videos\/c[a-z0-9]+$/);
  if (tab) await page.goto(`${page.url()}?tab=${tab}`);
  await expect(page.getByTestId("fake-player")).toBeVisible();
}

const tabpanel = (page: Page) => page.getByRole("tabpanel");

test.beforeEach(async ({ context }) => {
  await fakeYouTube(context);
});

test("overview: summary renders and its timestamps seek the player", async ({ page }) => {
  await openLesson(page);
  await expect(page.getByRole("heading", { level: 1, name: TITLE_FA })).toBeVisible();
  await expect(page.getByRole("tablist", { name: "بخش‌های یادگیری" })).toBeVisible();
  await expect(tabpanel(page).getByText("تمرین بازیابی حافظه را تقویت می‌کند.")).toBeVisible();
  await tabpanel(page).getByRole("button", { name: "پخش از 0:24" }).first().click();
  await expect.poll(() => seeks(page)).toEqual([24]);
});

test("a timestamp clicked before the player is ready is applied once it is", async ({ page, context }) => {
  await context.unroute("**/iframe_api");
  await fakeYouTube(context, { readyDelayMs: 2_500 });
  await page.goto("/dashboard");
  await page.getByRole("link", { name: new RegExp(TITLE_FA) }).first().click();
  await page.waitForURL(/\/videos\/c[a-z0-9]+$/);
  await tabpanel(page).getByRole("button", { name: "پخش از 1:30" }).first().click();
  await expect.poll(() => seeks(page), { timeout: 10_000 }).toEqual([90]);
});

test("timeline: chapters cover the video, seek, and mark the current chapter", async ({ page }) => {
  await openLesson(page);
  await page.getByRole("tab", { name: "فصل‌ها" }).click();
  await expect(page).toHaveURL(/tab=timeline/);
  const chapters = tabpanel(page).locator("ol > li");
  await expect(chapters).toHaveCount(3);
  await chapters.nth(1).getByRole("button", { name: "پخش از 1:00" }).click();
  await expect.poll(async () => (await seeks(page)).at(-1)).toBe(60);
  await expect(chapters.nth(1).getByText("در حال پخش")).toBeVisible();
  await chapters.nth(1).locator("button[aria-expanded]").click();
  await expect(chapters.nth(1).getByText("منحنی فراموشی ابینگهاوس")).toBeVisible();
});

test("the selected tab survives a reload", async ({ page }) => {
  await openLesson(page, "vocabulary");
  await expect(page.getByRole("tab", { name: "واژه‌ها" })).toHaveAttribute("aria-selected", "true");
});

test("vocabulary: filters, search, empty state and seeking", async ({ page }) => {
  await openLesson(page, "vocabulary");
  const cards = tabpanel(page).locator("ul > li");
  await expect(cards).toHaveCount(5);
  await page.getByRole("radio", { name: /اصطلاح/ }).first().click();
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("rule of thumb");
  await page.getByRole("radio", { name: /^همه/ }).first().click();
  await page.getByPlaceholder("جست‌وجوی واژه یا معنی…").fill("تثبیت");
  await expect(cards).toHaveCount(1);
  await expect(cards.first()).toContainText("consolidation");
  await cards.first().getByRole("button", { name: /^پخش از/ }).click();
  await expect.poll(async () => (await seeks(page)).at(-1)).toBe(156);
  await page.getByPlaceholder("جست‌وجوی واژه یا معنی…").fill("zzzz");
  await expect(page.getByText("موردی پیدا نشد")).toBeVisible();
});

test("transcript: click to seek, the active line follows playback, search and vocabulary hints", async ({ page }) => {
  await openLesson(page, "transcript");
  const lines = tabpanel(page).locator("li button[dir=ltr]");
  await expect(lines).toHaveCount(40);
  await expect(tabpanel(page).getByText("چرا دوباره‌خوانی جواب نمی‌دهد")).toBeVisible(); // chapter divider
  await lines.nth(10).click();
  await expect.poll(async () => (await seeks(page)).at(-1)).toBe(60);
  await expect(lines.nth(10)).toHaveAttribute("aria-current", "true");
  // The fake player plays in real time: 6 s later the next line is active.
  await expect(lines.nth(11)).toHaveAttribute("aria-current", "true", { timeout: 10_000 });
  // Scrubbing while paused also moves the highlight (time is sampled continuously).
  await page.evaluate(() => {
    const p = (window as unknown as { __player: { pauseVideo(): void; seekTo(s: number, a: boolean): void } }).__player;
    p.pauseVideo();
    p.seekTo(200, true);
  });
  await expect(lines.nth(33)).toHaveAttribute("aria-current", "true");

  await expect(tabpanel(page).locator('span[title="تمرین بازیابی"]').first()).toBeVisible(); // vocabulary underline
  const search = page.getByPlaceholder("جست‌وجو در متن انگلیسی…");
  await search.fill("memory");
  await expect(tabpanel(page).locator("mark")).toHaveCount(4); // 3 lines, one with two matches
  await expect(page.getByText("۱ از ۳")).toBeVisible();
  await search.press("Enter");
  await expect(page.getByText("۲ از ۳")).toBeVisible();
  await search.fill("qwertyuiop");
  await expect(page.getByText("بدون نتیجه")).toBeVisible();
});

test("notes: add with and without a timestamp, edit, delete, persist", async ({ page }) => {
  await openLesson(page, "notes");
  await expect(page.getByText("هنوز یادداشتی ندارید")).toBeVisible();
  await page.evaluate(() => (window as unknown as { __player: { seekTo(s: number, a: boolean): void } }).__player.seekTo(75, true));
  const draft = page.getByPlaceholder("نکته‌ای که می‌خواهید به خاطر بسپارید…");
  await draft.fill("منحنی فراموشی را مرور کنم");
  await page.getByRole("button", { name: "ذخیرهٔ یادداشت" }).click();
  const notes = tabpanel(page).locator("ul > li");
  await expect(notes).toHaveCount(1);
  await expect(notes.first().getByRole("button", { name: "پخش از 1:15" })).toBeVisible();

  await draft.fill("یادداشت بدون زمان");
  await page.getByRole("checkbox").uncheck();
  await draft.press("Control+Enter");
  await expect(notes).toHaveCount(2);
  await expect(notes.nth(1).getByText("بدون زمان", { exact: true })).toBeVisible();

  await notes.first().getByRole("button", { name: "ویرایش یادداشت" }).click();
  await notes.first().getByRole("textbox", { name: "ویرایش یادداشت" }).fill("منحنی فراموشی — ویرایش‌شده");
  await notes.first().getByRole("button", { name: "ذخیره", exact: true }).click();
  await expect(notes.first()).toContainText("ویرایش‌شده");

  await page.reload();
  await expect(tabpanel(page).locator("ul > li")).toHaveCount(2);
  page.once("dialog", (d) => void d.accept());
  await tabpanel(page).locator("ul > li").nth(1).getByRole("button", { name: "حذف یادداشت" }).click();
  await expect(tabpanel(page).locator("ul > li")).toHaveCount(1);
});

/** Stubs the chat POST with a streamed answer (NDJSON events); GET/DELETE reach the server. */
async function stubChat(page: Page, events: (question: string) => object[]) {
  await page.route("**/api/videos/*/chat", async (route: Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const { message } = route.request().postDataJSON() as { message: string };
    const body = events(message).map((e) => JSON.stringify(e)).join("\n") + "\n";
    await route.fulfill({ status: 200, contentType: "application/x-ndjson", body });
  });
}

const msg = (id: string, role: "user" | "assistant", content: string) => ({ id, role, content, citations: [], createdAt: new Date().toISOString() });

test("chat: a streamed answer renders, citation chips seek, general knowledge is set apart", async ({ page }) => {
  const answer = "مدرس می‌گوید **تمرین بازیابی** مؤثرتر از دوباره‌خوانی است [00:30].\n\n- مرور فاصله‌دار [01:36]\n\n### دانش عمومی\nاین روش در پژوهش‌های زیادی تأیید شده است.";
  await stubChat(page, (q) => [
    { type: "start", userMessage: msg("u1", "user", q) },
    { type: "delta", text: answer.slice(0, 40) },
    { type: "delta", text: answer.slice(40) },
    { type: "done", message: msg("a1", "assistant", answer) },
  ]);
  await openLesson(page);
  const chat = page.getByRole("complementary").getByRole("region", { name: "گفتگو با ویدیو" });
  await chat.getByRole("textbox").fill("چرا دوباره‌خوانی کافی نیست؟");
  await chat.getByRole("textbox").press("Enter");
  await expect(chat.getByText("چرا دوباره‌خوانی کافی نیست؟")).toBeVisible();
  await expect(chat.getByText("دانش عمومی — خارج از محتوای ویدیو")).toBeVisible();
  await chat.getByRole("button", { name: "پخش از 1:36" }).click();
  await expect.poll(async () => (await seeks(page)).at(-1)).toBe(96);
  await expect(chat.getByRole("textbox")).toHaveValue("");
});

test("chat: an error removes the question and keeps it in the input for a retry", async ({ page }) => {
  await stubChat(page, (q) => [{ type: "start", userMessage: msg("u2", "user", q) }, { type: "error", code: "AI_SERVICE_BUSY" }]);
  await openLesson(page);
  const chat = page.getByRole("complementary").getByRole("region", { name: "گفتگو با ویدیو" });
  await chat.getByRole("textbox").fill("سؤال آزمایشی");
  await chat.getByRole("button", { name: "ارسال" }).click();
  await expect(chat.getByRole("alert")).toBeVisible();
  await expect(chat.getByRole("textbox")).toHaveValue("سؤال آزمایشی");
  await expect(chat.locator("p", { hasText: "سؤال آزمایشی" })).toHaveCount(0);
});

test("chat: without an AI key the real server answers with a clear error", async ({ page }) => {
  await openLesson(page);
  const chat = page.getByRole("complementary").getByRole("region", { name: "گفتگو با ویدیو" });
  await chat.getByRole("textbox").fill("این ویدیو دربارهٔ چیست؟");
  await chat.getByRole("button", { name: "ارسال" }).click();
  await expect(chat.getByRole("alert")).toContainText("هوش مصنوعی");
  await expect(chat.getByRole("textbox")).toHaveValue("این ویدیو دربارهٔ چیست؟");
  await page.reload();
  await expect(page.getByRole("complementary").getByText("این ویدیو دربارهٔ چیست؟")).toHaveCount(0); // not saved
});

test("no horizontal overflow on the workspace", async ({ page }) => {
  await openLesson(page);
  for (const tab of ["خلاصه", "فصل‌ها", "واژه‌ها", "متن کامل", "یادداشت‌ها"]) {
    await page.getByRole("tab", { name: tab }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
});
