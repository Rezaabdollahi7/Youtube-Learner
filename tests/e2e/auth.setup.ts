import { expect, test as setup } from "@playwright/test";
import { AUTH_FILE, OWNER } from "./env";

/** Logs in once as the seeded owner; the other projects reuse the session. */
setup("log in as the owner", async ({ page }) => {
  await page.goto("/login");
  await page.fill("#email", OWNER.email);
  await page.fill("#password", OWNER.password);
  await page.getByRole("button", { name: "ورود" }).click();
  await page.waitForURL("**/dashboard");
  await expect(page.getByText("How to Learn Anything Faster").or(page.getByText("چگونه هر چیزی را سریع‌تر یاد بگیریم")).first()).toBeVisible();
  await page.context().storageState({ path: AUTH_FILE });
});
