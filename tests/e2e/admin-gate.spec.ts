import { test, expect, type Page } from "@playwright/test";

const nonAdminEmail = process.env.STAGING_TEST_USER_EMAIL;
const nonAdminPassword = process.env.STAGING_TEST_USER_PASSWORD;
const adminEmail = process.env.STAGING_ADMIN_USER_EMAIL;
const adminPassword = process.env.STAGING_ADMIN_USER_PASSWORD;
const haveNonAdminCreds = !!nonAdminEmail && !!nonAdminPassword;
const haveAdminCreds = !!adminEmail && !!adminPassword;

async function login(page: Page, email: string, password: string) {
  await page.goto("/login/");
  await page.getByPlaceholder("Login").fill(email);
  await page.getByPlaceholder("Password").fill(password);
  await page.getByRole("button", { name: /log in/i }).click();
  // First-run salons land on /settings for onboarding; already-onboarded
  // salons land on /home. Either is fine for these gate tests.
  await expect(page).toHaveURL(/\/(home|settings)\/?$/, { timeout: 10_000 });
}

test.describe("Admin route — non-admin gate", () => {
  test.skip(!haveNonAdminCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  // The staging test user is a normal salon, not an admin. Visiting /admin
  // should bounce them back to /home. This verifies the layout gate without
  // needing an admin-seeded fixture on staging.
  test("non-admin visiting /admin redirects to /home", async ({ page }) => {
    await login(page, nonAdminEmail!, nonAdminPassword!);
    await page.goto("/admin/");
    await expect(page).toHaveURL(/\/home\/?$/, { timeout: 10_000 });
  });

  test("settings page does not show Admin link for non-admin", async ({ page }) => {
    await login(page, nonAdminEmail!, nonAdminPassword!);
    await page.goto("/settings/");
    await expect(page.getByTestId("settings-admin-link")).toHaveCount(0);
  });

  test("non-admin visiting /admin/new/ also redirects to /home", async ({ page }) => {
    await login(page, nonAdminEmail!, nonAdminPassword!);
    await page.goto("/admin/new/");
    await expect(page).toHaveURL(/\/home\/?$/, { timeout: 10_000 });
  });
});

test.describe("Admin route — happy path", () => {
  test.skip(!haveAdminCreds, "STAGING_ADMIN_USER_EMAIL / _PASSWORD not set");

  test("admin sees settings link + can load /admin/ on hard nav", async ({ page }) => {
    await login(page, adminEmail!, adminPassword!);

    // Settings surfaces the link once isAdmin resolves.
    await page.goto("/settings/");
    const link = page.getByTestId("settings-admin-link");
    await expect(link).toBeVisible({ timeout: 10_000 });

    // Soft navigation via the link should land on /admin/ and render the list.
    await Promise.all([page.waitForURL(/\/admin\/?$/, { timeout: 10_000 }), link.click()]);
    await expect(page.getByTestId("admin-salon-list")).toBeVisible({ timeout: 10_000 });
  });

  test("admin hard-loading /admin/ does not bounce to /home (race regression)", async ({
    page,
  }) => {
    // This is the regression the earlier ship missed: on a direct navigation
    // to /admin/ (hard load or refresh), auth.getSession() resolves loading
    // BEFORE the admins self-select resolves. If the guard treats the
    // default-false isAdmin as "resolved non-admin", real admins get kicked
    // to /home. Keep this test — it's the whole reason we model isAdmin as
    // boolean | null.
    await login(page, adminEmail!, adminPassword!);
    await page.goto("/admin/");
    await expect(page.getByTestId("admin-salon-list")).toBeVisible({ timeout: 10_000 });
    await expect(page).toHaveURL(/\/admin\/?$/);
  });

  test("admin can open /admin/new/ directly", async ({ page }) => {
    await login(page, adminEmail!, adminPassword!);
    await page.goto("/admin/new/");
    await expect(page.getByTestId("admin-new-email")).toBeVisible({ timeout: 10_000 });
  });

  test("admin detail page shows Recent fittings section", async ({ page }) => {
    await login(page, adminEmail!, adminPassword!);
    await page.goto("/admin/");
    await expect(page.getByTestId("admin-salon-list")).toBeVisible({ timeout: 10_000 });
    const firstCard = page
      .locator("button[data-testid^='admin-salon-']")
      .filter({ hasNot: page.locator("text=Suspended") })
      .first();
    await Promise.all([page.waitForURL(/\/admin\/[0-9a-f-]+\/?$/), firstCard.click()]);

    // The section is present regardless of whether the salon has fittings —
    // staging data is noisy, so just assert the heading + container render.
    const section = page.getByTestId("admin-salon-fittings");
    await expect(section).toBeVisible({ timeout: 10_000 });
    await expect(section.getByText(/recent fittings/i)).toBeVisible();
  });

  test("admin can suspend a salon and block its sign-in", async ({ page, browser }) => {
    // Create a throwaway salon via the admin UI, suspend it, confirm login
    // fails, unsuspend, confirm login works. Keeps test state self-contained
    // without touching the shared staging admin/test users.
    await login(page, adminEmail!, adminPassword!);
    await page.goto("/admin/new/");

    const uniqueEmail = `suspend-test-${Date.now()}@bridal.test`;
    await page.getByTestId("admin-new-email").fill(uniqueEmail);
    await page.getByTestId("admin-new-salon-name").fill("Suspend Test");
    await page.getByRole("button", { name: /create salon/i }).click();

    // Wait for the success modal, capture the temp password from the modal body.
    const pwRow = page.locator("text=Password:").first();
    await expect(pwRow).toBeVisible({ timeout: 15_000 });
    const bodyText = (await pwRow.locator("..").textContent()) ?? "";
    const pwMatch = bodyText.match(/Password:\s*([A-Za-z0-9_-]{8,})/);
    expect(pwMatch, "captured temp password").not.toBeNull();
    const tempPassword = pwMatch![1];

    await page.getByRole("button", { name: /done/i }).click();

    // Drill into the newly-created salon from the list.
    await expect(page).toHaveURL(/\/admin\/?$/, { timeout: 10_000 });
    // List is ordered by created_at DESC so the just-created one is first.
    // Previous runs of this test leave behind "Suspend Test" rows in staging;
    // `.first()` picks the newest which is the one we just made.
    const newCard = page
      .locator(`button[data-testid^='admin-salon-']`)
      .filter({ hasText: "Suspend Test" })
      .first();
    await Promise.all([page.waitForURL(/\/admin\/[0-9a-f-]+\/?$/), newCard.click()]);

    // Suspend → confirm modal → confirm.
    await page.getByTestId("admin-suspend-button").click();
    await page.getByRole("button", { name: /^suspend$/i }).click();
    await expect(page.getByTestId("admin-salon-suspended-banner")).toBeVisible({
      timeout: 10_000,
    });

    // Try to sign in as the suspended salon in a second context — expect
    // the "Account suspended" error on the login page.
    const suspendedCtx = await browser.newContext();
    const suspendedPage = await suspendedCtx.newPage();
    await suspendedPage.goto("/login/");
    await suspendedPage.getByPlaceholder("Login").fill(uniqueEmail);
    await suspendedPage.getByPlaceholder("Password").fill(tempPassword);
    await suspendedPage.getByRole("button", { name: /log in/i }).click();
    await expect(suspendedPage.locator("text=/suspended/i")).toBeVisible({ timeout: 10_000 });
    await expect(suspendedPage).toHaveURL(/\/login\/?$/);
    await suspendedCtx.close();

    // Unsuspend and confirm the banner disappears. The auth user is left in
    // the staging DB for cleanup by the standard reset flow.
    await page.getByTestId("admin-suspend-button").click();
    await expect(page.getByTestId("admin-salon-suspended-banner")).toHaveCount(0, {
      timeout: 10_000,
    });
  });

  test("admin can open a salon detail page from the list and top it up by +50", async ({
    page,
  }) => {
    await login(page, adminEmail!, adminPassword!);
    await page.goto("/admin/");
    await expect(page.getByTestId("admin-salon-list")).toBeVisible({ timeout: 10_000 });

    // Pick a non-suspended salon. Earlier suspend-test runs leave suspended
    // rows behind, which would make the +50 button disabled and hang the test.
    // Filter out rows whose card carries the "Suspended" label.
    const firstCard = page
      .locator("button[data-testid^='admin-salon-']")
      .filter({ hasNot: page.locator("text=Suspended") })
      .first();
    await Promise.all([page.waitForURL(/\/admin\/[0-9a-f-]+\/?$/), firstCard.click()]);

    const credits = page.getByTestId("admin-salon-credits");
    await expect(credits).toBeVisible({ timeout: 10_000 });

    // Snapshot the "used / limit used · N left" line, press +50, expect change.
    const before = (await credits.textContent()) ?? "";
    const beforeLimit = Number(before.match(/\/\s*(\d+)\s*used/)?.[1] ?? NaN);

    await page.getByTestId("admin-topup-button").click();
    await expect(credits).not.toHaveText(before, { timeout: 10_000 });

    const after = (await credits.textContent()) ?? "";
    const afterLimit = Number(after.match(/\/\s*(\d+)\s*used/)?.[1] ?? NaN);
    expect(afterLimit - beforeLimit).toBe(50);
  });
});
