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

test.describe("brides CRUD", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("create → edit → soft-delete round trip", async ({ page }) => {
    const unique = `E2E-${Date.now()}`;
    const edited = `${unique}-edited`;

    await login(page);

    // Home card presence (full nav integration arrives in Slice 5).
    await expect(page.getByText("Manage brides and their photos")).toBeVisible();

    // Skip the home card click and navigate directly — more stable across
    // copy tweaks on the home page.
    await page.goto("/brides/");
    await expect(page).toHaveURL(/\/brides\/?$/);

    // Create
    await page.getByRole("button", { name: /add bride/i }).click();
    await expect(page).toHaveURL(/\/brides\/new\/?$/);
    await page.getByLabel("Name").fill(unique);
    await page.getByLabel("Phone").fill("+1 555 000 1111");
    await page.getByRole("button", { name: /^Save$/ }).click();

    // Lands on detail page
    await expect(page).toHaveURL(/\/brides\/[0-9a-f-]+\/?$/, { timeout: 8_000 });
    await expect(page.locator("body")).toContainText(unique, { timeout: 10_000 });
    await expect(page.locator("body")).toContainText("+1 555 000 1111");

    // Edit
    await page.getByRole("button", { name: /edit bride/i }).click();
    const editName = page.getByLabel("Name");
    await editName.fill(edited);
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.locator("body")).toContainText(edited, { timeout: 10_000 });

    // Back to list, confirm she's there
    await page.goto("/brides/");
    await expect(page.locator("body")).toContainText(edited, { timeout: 10_000 });

    // Soft-delete from detail — open her row, hit the header trash
    await page.getByText(edited).first().click();
    await expect(page).toHaveURL(/\/brides\/[0-9a-f-]+\/?$/);
    await page.getByRole("button", { name: /delete bride/i }).click();
    await page.getByRole("button", { name: /^Delete$/ }).click();
    await expect(page).toHaveURL(/\/brides\/?$/, { timeout: 8_000 });
    await expect(page.locator("body")).not.toContainText(edited, { timeout: 5_000 });
  });
});
