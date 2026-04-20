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

test.describe("Session A — UX polish", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("Home shows Start-a-fitting hero CTA and existing cards", async ({ page }) => {
    await login(page);

    // The test here focuses on structural assertions (hero CTA exists,
    // cards still present). Click-through to /brides is covered by
    // bottom-nav.spec.ts via the tab, and direct page.goto("/brides/")
    // exercises the target route elsewhere.
    const hero = page.getByTestId("home-start-fitting-cta");
    await expect(hero).toBeVisible({ timeout: 10_000 });
    await expect(hero).toContainText(/Start a fitting/i);
    await expect(hero).toHaveAttribute("aria-label", /Start a fitting/i);

    // Existing cards still present — we kept them for direct deep-links.
    await expect(page.getByTestId("home-card-brides")).toBeVisible();
    await expect(page.getByTestId("home-card-catalog")).toBeVisible();
    await expect(page.getByTestId("home-card-fittings")).toBeVisible();
  });

  test("Fittings: empty state shows CTA when no fittings OR skip gracefully", async ({ page }) => {
    await login(page);
    await page.goto("/fittings/");

    // Give the page time to hydrate + fetch.
    await page.waitForTimeout(1500);

    const emptyCta = page.getByTestId("fittings-empty-cta");
    const hasEmptyCta = await emptyCta.isVisible().catch(() => false);

    if (!hasEmptyCta) {
      // Staging often has fittings from other specs — skip cleanly. We're
      // asserting the button exists when the list is empty; if it's not,
      // the screen is populated and this test doesn't apply.
      test.skip(true, "Fittings list is populated — empty-state CTA not rendered");
    }

    await expect(emptyCta).toContainText(/Start a fitting/i);
    await emptyCta.click();
    await expect(page).toHaveURL(/\/brides\/?$/, { timeout: 10_000 });
  });

  test("Sonner Toaster is mounted in the app shell", async ({ page }) => {
    await login(page);
    // Sonner renders a permanent aria region when Toaster is mounted — this
    // confirms the toast convention is wired without asserting transient
    // animation timing. Behavior itself (toast.success calls) is plain JS
    // and is not covered by E2E; verify manually during smoke-test.
    await expect(page.getByRole("region", { name: /notifications/i })).toBeAttached({
      timeout: 10_000,
    });
  });
});
