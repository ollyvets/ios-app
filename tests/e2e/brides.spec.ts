import { test, expect, type Page } from "@playwright/test";

const email = process.env.STAGING_TEST_USER_EMAIL;
const password = process.env.STAGING_TEST_USER_PASSWORD;
const haveCreds = !!email && !!password;

// 1x1 transparent PNG — 67 bytes, uploads straight through compressImage
// (well under the 10MB threshold so the client returns it unchanged).
const TINY_PNG = Buffer.from(
  "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489000000" +
    "0d49444154789c63fccfc00000000300015a915c3e0000000049454e44ae426082",
  "hex"
);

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
    name: filename,
    mimeType: "image/png",
    buffer: TINY_PNG,
  });
}

test.describe("brides CRUD", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("create → edit → soft-delete round trip", async ({ page }) => {
    const unique = `E2E-${Date.now()}`;
    const edited = `${unique}-edited`;

    await login(page);

    // Home card presence (copy changed in Slice 5 when the nav swap landed).
    await expect(page.getByText(/pick a bride to start a try-on/i)).toBeVisible();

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
