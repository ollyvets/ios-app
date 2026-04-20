import { test, expect, type Page } from "@playwright/test";
import { BRIDE_JPG, DRESS_JPG } from "./_fixtures";

const email = process.env.STAGING_TEST_USER_EMAIL;
const password = process.env.STAGING_TEST_USER_PASSWORD;
const haveCreds = !!email && !!password;

async function login(page: Page) {
  await page.goto("/login/");
  await page.getByPlaceholder("Login").fill(email!);
  await page.getByPlaceholder("Password").fill(password!);
  await page.getByRole("button", { name: /log in/i }).click();
  await expect(page).toHaveURL(/\/home\/?$/, { timeout: 10_000 });
}

async function softDeleteBrideByName(page: Page, name: string) {
  await page.goto("/brides/");
  const row = page.getByRole("button", { name: new RegExp(name) });
  if ((await row.count()) === 0) return;
  await row.first().click();
  await expect(page).toHaveURL(/\/brides\/[0-9a-f-]+\/?$/, { timeout: 8_000 });
  await page.getByRole("button", { name: /delete bride/i }).click();
  const confirm = page.getByRole("button", { name: /^Delete$/ });
  await expect(confirm).toBeVisible();
  await confirm.click();
  await expect(page).toHaveURL(/\/brides\/?$/, { timeout: 8_000 });
}

test.describe("Slice 4 — tryon started from bride page", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("bride → upload photo → Try on dresses → pick → fitting-details", async ({ page }) => {
    const unique = `E2E-fit-${Date.now()}`;

    // Always try to clean up, even on early failure. Uses the unique tag
    // rather than holding an id — robust even if the test crashed before
    // reaching the detail page.
    test.info().annotations.push({ type: "cleanup", description: unique });
    try {
      await login(page);

      // 1. Ensure a dress exists so the tryon picker has something to pick.
      //    Upload fresh — newest row sorts first in both catalog and tryon grids.
      await page.goto("/catalog/");
      const before = await page.locator('[data-testid="dress-card"]').count();
      await page.locator('[data-testid="catalog-file-input"]').setInputFiles({
        name: "dress.jpg",
        mimeType: "image/jpeg",
        buffer: DRESS_JPG,
      });
      // Feature A: every upload prompts a "Name this dress" modal.
      await page.getByTestId("pending-name-input").fill(`dress-${unique}`);
      await page.getByRole("button", { name: /^Save$/ }).click();
      await expect
        .poll(async () => page.locator('[data-testid="dress-card"]').count(), {
          timeout: 15_000,
        })
        .toBeGreaterThan(before);

      // 2. Create a bride and upload a photo to her gallery.
      await page.goto("/brides/new/");
      await page.getByLabel("Name").fill(unique);
      await page.getByRole("button", { name: /^Save$/ }).click();
      await expect(page).toHaveURL(/\/brides\/[0-9a-f-]+\/?$/, { timeout: 10_000 });

      await page.locator('[data-testid="bride-photo-input"]').setInputFiles({
        name: "bride.jpg",
        mimeType: "image/jpeg",
        buffer: BRIDE_JPG,
      });
      await expect(page.locator("body")).toContainText("Photos · 1 / 3", { timeout: 10_000 });

      // 3. CTA enabled (first photo auto-selected), click it.
      const cta = page.getByTestId("start-tryon");
      await expect(cta).toBeEnabled();
      await cta.click();

      // 4. Land on /tryon with bride context visible.
      await expect(page).toHaveURL(/\/tryon\/?$/, { timeout: 8_000 });
      await expect(page.locator("body")).toContainText("Pick dresses");
      await expect(page.locator("body")).toContainText(unique);

      // 5. Pick the first tryon dress tile.
      const firstDress = page.getByTestId("tryon-dress-tile").first();
      await expect(firstDress).toBeVisible({ timeout: 10_000 });
      await firstDress.click();

      // 6. Generate → fitting-details. generate-fitting now submits FASHN
      //    jobs server-side before returning, so the URL lands directly on
      //    the fitting detail page (no /fittings/processing/ screen anymore).
      //    Bumped timeout to 15s: server-side FASHN submission adds up to a
      //    few seconds on top of the original navigation budget.
      await page.getByRole("button", { name: /^Generate/ }).click();
      await expect(page).toHaveURL(/\/fittings\/[0-9a-f-]+\/?$/, { timeout: 15_000 });
    } finally {
      await softDeleteBrideByName(page, unique).catch(() => {
        // best-effort — /ship runs reset:staging before the preview smoke-test,
        // so a leftover bride from a failed CI run won't pollute manual testing.
      });
    }
  });

  test("no pending_tryon → redirected to /brides", async ({ page }) => {
    await login(page);
    await page.goto("/tryon/");
    await expect(page).toHaveURL(/\/brides\/?$/, { timeout: 5_000 });
  });
});
