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

test.describe("Slice 5 — bottom nav", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("nav has Brides, not Try-On; Brides tab navigates", async ({ page }) => {
    await login(page);

    const nav = page.getByRole("navigation").first();

    // Brides is present, Try-On is gone.
    await expect(nav.getByText("Brides")).toBeVisible();
    await expect(nav.getByText("Try-On")).toHaveCount(0);

    // Tab still includes the other expected labels so we didn't wipe the wrong one.
    // "Settings" was renamed to "Profile" in Feature B.1.
    for (const label of ["Home", "Catalog", "Fittings", "Profile"]) {
      await expect(nav.getByText(label)).toBeVisible();
    }

    // Clicking Brides routes to /brides. Generous timeout because CI's
    // static-export + npx serve path sometimes takes >5s to chunk-load the
    // target route on a cold click.
    await nav.getByText("Brides").click();
    await expect(page).toHaveURL(/\/brides\/?$/, { timeout: 15_000 });
  });

  test("home no longer shows the Try-On card", async ({ page }) => {
    await login(page);
    await expect(page.locator("body")).not.toContainText(/start new try[- ]?on/i);
  });
});
