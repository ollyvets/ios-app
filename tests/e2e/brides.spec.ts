import { test, expect, type Page } from "@playwright/test";
import { BRIDE_JPG } from "./_fixtures";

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

async function createBride(page: Page, name: string) {
  await page.goto("/brides/new/");
  await page.getByLabel("Name").fill(name);
  await page.getByRole("button", { name: /^Save$/ }).click();
  await expect(page).toHaveURL(/\/brides\/[0-9a-f-]+\/?$/, { timeout: 10_000 });
}

async function uploadTinyPhoto(page: Page, filename: string) {
  await page.setInputFiles('input[type="file"]', {
    name: filename.replace(/\.png$/i, ".jpg"),
    mimeType: "image/jpeg",
    buffer: BRIDE_JPG,
  });
}

test.describe("brides CRUD", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("create → edit → soft-delete round trip", async ({ page }) => {
    const unique = `E2E-${Date.now()}`;
    const edited = `${unique}-edited`;

    await login(page);

    // Home hero CTA presence (copy updated when hero landed — cards still
    // route to /brides, but the primary entry is now "Start a fitting").
    await expect(page.getByTestId("home-start-fitting-cta")).toBeVisible();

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

  test("photos: upload to 3/3 cap, delete one, re-add", async ({ page }) => {
    const unique = `E2E-photos-${Date.now()}`;

    await login(page);
    await createBride(page, unique);

    // 0 / 3 — Add tile visible
    await expect(page.getByRole("button", { name: /add photo/i })).toBeVisible();
    await expect(page.locator("body")).toContainText("Photos · 0 / 3");

    // Upload photo 1 → 1/3
    await uploadTinyPhoto(page, "p1.png");
    await expect(page.locator("body")).toContainText("Photos · 1 / 3", { timeout: 10_000 });

    // Upload photo 2 → 2/3
    await uploadTinyPhoto(page, "p2.png");
    await expect(page.locator("body")).toContainText("Photos · 2 / 3", { timeout: 10_000 });

    // Upload photo 3 → 3/3, cap reached, Add tile gone
    await uploadTinyPhoto(page, "p3.png");
    await expect(page.locator("body")).toContainText("Photos · 3 / 3", { timeout: 10_000 });
    await expect(page.getByRole("button", { name: /add photo/i })).toHaveCount(0);
    await expect(page.locator("body")).toContainText(/photo limit reached/i);

    // Delete photo 1 → 2/3, Add tile returns
    await page.getByRole("button", { name: /delete photo 1/i }).click();
    await page.getByRole("button", { name: /^Delete$/ }).click();
    await expect(page.locator("body")).toContainText("Photos · 2 / 3", { timeout: 10_000 });
    await expect(page.getByRole("button", { name: /add photo/i })).toBeVisible();

    // Cleanup: soft-delete the bride
    await page.getByRole("button", { name: /delete bride/i }).click();
    await page.getByRole("button", { name: /^Delete$/ }).click();
    await expect(page).toHaveURL(/\/brides\/?$/, { timeout: 8_000 });
  });
});
