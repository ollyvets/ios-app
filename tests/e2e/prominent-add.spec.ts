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

test.describe("prominent Add CTAs on Catalog + Brides", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("Brides: sticky CTA navigates to /brides/new", async ({ page }) => {
    await login(page);
    await page.goto("/brides/");

    // Either the list has brides (sticky CTA) or it doesn't (empty-state CTA).
    // Both scenarios are covered: one of the two buttons must be visible.
    const addCta = page.getByTestId("brides-add-cta");
    const emptyCta = page.getByTestId("brides-empty-cta");
    await expect(addCta.or(emptyCta)).toBeVisible({ timeout: 10_000 });

    const visible = (await addCta.isVisible()) ? addCta : emptyCta;
    await visible.click();
    await expect(page).toHaveURL(/\/brides\/new\/?$/, { timeout: 5_000 });
  });

  test("Catalog: sticky CTA opens the file picker", async ({ page }) => {
    await login(page);
    await page.goto("/catalog/");

    const addCta = page.getByTestId("catalog-add-cta");
    const emptyCta = page.getByTestId("catalog-empty-cta");
    await expect(addCta.or(emptyCta)).toBeVisible({ timeout: 10_000 });

    // Clicking "Add dress" should trigger the hidden file input, not navigate.
    // Verifying a fileChooser event is the most direct assertion.
    const visible = (await addCta.isVisible()) ? addCta : emptyCta;
    const [chooser] = await Promise.all([page.waitForEvent("filechooser"), visible.click()]);
    expect(chooser).toBeTruthy();
  });
});
