import { expect, test as setup } from "@playwright/test";

// Signs in once as the local-only seed user (supabase/seed.sql; never exists
// on prod) and saves the session for the flow tests.
const EMAIL = process.env.E2E_EMAIL ?? "test@fintra.local";
const PASSWORD = process.env.E2E_PASSWORD ?? "fintra-local-test";

setup("sign in", async ({ page }) => {
  await page.goto("/sign-in");
  await page.locator("#email").fill(EMAIL);
  await page.locator("#password").fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/dashboard/, { timeout: 30_000 });
  await expect(page.locator("body")).not.toContainText("Invalid login");
  await page.context().storageState({ path: "e2e/.auth/user.json" });
});
