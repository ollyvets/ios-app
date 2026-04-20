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

test.describe("per-bride fittings list on detail page", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("empty bride shows empty state; new fitting appears after try-on", async ({ page }) => {
    const unique = `E2E-bf-${Date.now()}`;
    test.info().annotations.push({ type: "cleanup", description: unique });

    try {
      await login(page);

      // 1. Ensure a dress exists.
      await page.goto("/catalog/");
      const before = await page.locator('[data-testid="dress-card"]').count();
      await page.locator('[data-testid="catalog-file-input"]').setInputFiles({
        name: "dress.jpg",
        mimeType: "image/jpeg",
        buffer: DRESS_JPG,
      });
      await page.getByTestId("pending-name-input").fill(`dress-${unique}`);
      await page.getByRole("button", { name: /^Save$/ }).click();
      await expect
        .poll(async () => page.locator('[data-testid="dress-card"]').count(), {
          timeout: 15_000,
        })
        .toBeGreaterThan(before);

      // 2. Create a bride + upload a photo.
      await page.goto("/brides/new/");
      await page.getByLabel("Name").fill(unique);
      await page.getByRole("button", { name: /^Save$/ }).click();
      await expect(page).toHaveURL(/\/brides\/[0-9a-f-]+\/?$/, { timeout: 10_000 });
      const brideUrl = page.url();

      // 3. Empty state — no fittings yet.
      await expect(page.getByTestId("bride-fittings-section")).toBeVisible();
      await expect(page.getByTestId("bride-fittings-empty")).toBeVisible({ timeout: 5_000 });
      await expect(page.getByTestId("bride-fitting-row")).toHaveCount(0);

      // 4. Upload bride photo so try-on CTA becomes enabled.
      await page.locator('[data-testid="bride-photo-input"]').setInputFiles({
        name: "bride.jpg",
        mimeType: "image/jpeg",
        buffer: BRIDE_JPG,
      });
      await expect(page.locator("body")).toContainText("Photos · 1 / 3", { timeout: 10_000 });

      // 5. Start the try-on.
      await page.getByTestId("start-tryon").click();
      await expect(page).toHaveURL(/\/tryon\/?$/, { timeout: 8_000 });
      await page.getByTestId("tryon-dress-tile").first().click();
      await page.getByRole("button", { name: /^Generate/ }).click();

      // 6. Processing page → fitting details page. FASHN_MOCK finishes fast
      //    but we give the pipeline a generous window.
      await expect(page).toHaveURL(/\/fittings\/[0-9a-f-]+\/?$/, { timeout: 60_000 });

      // 7. Back to bride page — new fitting row must appear.
      await page.goto(brideUrl);
      await expect(page.getByTestId("bride-fittings-empty")).toHaveCount(0);
      const rows = page.getByTestId("bride-fitting-row");
      await expect(rows).toHaveCount(1, { timeout: 10_000 });

      // 8. Click the row → lands on /fittings/[id]. The bride-origin hint is
      //    stored in sessionStorage, not the URL (serve's trailingSlash
      //    normalization strips query params in CI).
      await rows.first().click();
      await expect(page).toHaveURL(/\/fittings\/[0-9a-f-]+\/?$/, { timeout: 8_000 });

      // 9. Back button in the TopBar should return to THIS bride (honoring the
      //    fitting_origin=bride session hint), not the global /fittings tab.
      await page.getByRole("button", { name: new RegExp(`‹ ${unique}`) }).click();
      await expect(page).toHaveURL(brideUrl, { timeout: 8_000 });

      // 10. Delete the fitting from the bride page via the trash + confirm.
      await page.getByTestId("bride-fitting-delete").first().click();
      await page.getByRole("button", { name: /^Delete$/ }).click();
      await expect(page.getByTestId("bride-fitting-row")).toHaveCount(0, { timeout: 10_000 });
      await expect(page.getByTestId("bride-fittings-empty")).toBeVisible();
    } finally {
      await softDeleteBrideByName(page, unique).catch(() => {});
    }
  });
});
