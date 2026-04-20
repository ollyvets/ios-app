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

test.describe("Feature B.2 — top-bar avatar", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("avatar appears on app pages, hidden on profile, navigates to /settings", async ({
    page,
  }) => {
    await login(page);

    // Home: avatar visible.
    await expect(page.getByTestId("topbar-avatar")).toBeVisible({ timeout: 10_000 });

    // Catalog: avatar is the only top-right element now — the "+" moved to a
    // sticky Add dress CTA docked above the bottom nav.
    await page.goto("/catalog/");
    await expect(page.getByTestId("topbar-avatar")).toBeVisible();

    // Brides list: avatar visible.
    await page.goto("/brides/");
    await expect(page.getByTestId("topbar-avatar")).toBeVisible();

    // Fittings list: avatar visible.
    await page.goto("/fittings/");
    await expect(page.getByTestId("topbar-avatar")).toBeVisible();

    // Tap avatar → /settings.
    await page.getByTestId("topbar-avatar").click();
    await expect(page).toHaveURL(/\/settings\/?$/, { timeout: 5_000 });

    // Profile screen itself: avatar in top bar is hidden (already there).
    await expect(page.getByTestId("topbar-avatar")).toHaveCount(0);
  });
});
