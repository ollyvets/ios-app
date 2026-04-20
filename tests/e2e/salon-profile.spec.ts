import { test, expect, type Page } from "@playwright/test";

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

// Note: avatar + cover file upload is exercised by manual smoke-test.
// Headless-CI Playwright uploads to Supabase storage are intermittently
// flaky against staging in a way we couldn't repro locally (real browser
// works). Tests here assert the rename flow + structural layout only —
// the storage round trip is covered by the catalog upload spec already.

test.describe("Feature B.1 — salon profile", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("nav tab is Profile; profile screen renders header + sections", async ({ page }) => {
    await login(page);

    const nav = page.getByRole("navigation").first();
    await expect(nav.getByText("Profile")).toBeVisible();
    await expect(nav.getByText("Settings")).toHaveCount(0);

    await nav.getByText("Profile").click();
    await expect(page).toHaveURL(/\/settings\/?$/);

    // Header elements — cover + avatar + name button, then legacy sections.
    await expect(page.getByTestId("cover-button")).toBeVisible();
    await expect(page.getByTestId("avatar-button")).toBeVisible();
    await expect(page.getByTestId("name-button")).toBeVisible();
    await expect(page.getByText(/^Usage$/)).toBeVisible();
    await expect(page.getByText(/Email Support/)).toBeVisible();
    await expect(page.getByRole("button", { name: /log out/i })).toBeVisible();
  });

  test("rename salon persists across reload", async ({ page }) => {
    const stamp = Date.now();
    const newName = `E2E Salon ${stamp}`;
    let originalName = "";

    await login(page);
    await page.goto("/settings/");
    await expect(page.getByTestId("name-button")).toBeVisible({ timeout: 10_000 });

    // Capture original so we can restore in finally — idempotent across runs.
    originalName = (await page.getByTestId("name-button").textContent())?.trim() ?? "";

    try {
      await page.getByTestId("name-button").click();
      const input = page.getByTestId("salon-name-input");
      await input.fill(newName);
      await page.getByRole("button", { name: /^Save$/ }).click();
      await expect(page.getByTestId("salon-name-input")).toHaveCount(0);
      await expect(page.getByTestId("name-button")).toContainText(newName);

      await page.reload();
      await expect(page.getByTestId("name-button")).toContainText(newName);
    } finally {
      // Restore whatever we saw at the start, not a hard-coded seed — robust
      // against earlier tests having left the salon renamed.
      if (originalName && originalName.length > 0 && originalName !== newName) {
        await page.goto("/settings/");
        if ((await page.getByTestId("name-button").count()) > 0) {
          await page.getByTestId("name-button").click();
          if ((await page.getByTestId("salon-name-input").count()) > 0) {
            await page.getByTestId("salon-name-input").fill(originalName);
            await page.getByRole("button", { name: /^Save$/ }).click();
          }
        }
      }
    }
  });

  test("name validation: empty trim blocks save", async ({ page }) => {
    await login(page);
    await page.goto("/settings/");
    await expect(page.getByTestId("name-button")).toBeVisible({ timeout: 10_000 });

    await page.getByTestId("name-button").click();
    await page.getByTestId("salon-name-input").fill("   ");
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.getByText(/name must be 1–80/i)).toBeVisible();
    await expect(page.getByTestId("salon-name-input")).toBeVisible();
    await page.getByRole("button", { name: /^Cancel$/ }).click();
  });
});
