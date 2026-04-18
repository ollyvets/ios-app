import { test, expect } from "@playwright/test";

test.describe("login page", () => {
  test("renders login + password fields and a Log In button", async ({ page }) => {
    await page.goto("/login/");
    await expect(page.getByPlaceholder("Login")).toBeVisible();
    await expect(page.getByPlaceholder("Password")).toBeVisible();
    await expect(page.getByRole("button", { name: /log in/i })).toBeVisible();
  });

  test("shows an error for invalid credentials", async ({ page }) => {
    await page.goto("/login/");
    await page.getByPlaceholder("Login").fill("nobody@bridal.test");
    await page.getByPlaceholder("Password").fill("wrong-password-here");
    await page.getByRole("button", { name: /log in/i }).click();
    // Supabase returns an auth error; login stays on page and surfaces a message.
    await expect(page).toHaveURL(/\/login\/?$/);
    await expect(page.locator("body")).toContainText(/incorrect|invalid|error/i, {
      timeout: 7_000,
    });
  });

  test("has a visible demo mode entry", async ({ page }) => {
    await page.goto("/login/");
    await expect(page.getByRole("button", { name: /demo/i })).toBeVisible();
  });
});
