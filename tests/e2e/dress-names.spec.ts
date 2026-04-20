import { test, expect, type Page } from "@playwright/test";

const email = process.env.STAGING_TEST_USER_EMAIL;
const password = process.env.STAGING_TEST_USER_PASSWORD;
const haveCreds = !!email && !!password;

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

async function uploadDress(page: Page, name: string) {
  await page.locator('[data-testid="catalog-file-input"]').setInputFiles({
    name: `${name}.png`,
    mimeType: "image/png",
    buffer: TINY_PNG,
  });
  await page.getByTestId("pending-name-input").fill(name);
  await page.getByRole("button", { name: /^Save$/ }).click();
  await expect(page.getByTestId("pending-name-input")).toHaveCount(0, { timeout: 10_000 });
}

async function deleteDressByName(page: Page, name: string) {
  await page.goto("/catalog/");
  const tile = page.getByRole("button", { name: new RegExp(`^Edit ${name}$`) });
  if ((await tile.count()) === 0) return;
  await tile.first().click();
  await page.getByRole("button", { name: /^Delete dress$/ }).click();
  await page.getByRole("button", { name: /^Delete$/ }).click();
}

test.describe("Feature A — dress names + search", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("upload with name → tile + search → rename → delete", async ({ page }) => {
    const stamp = Date.now();
    const unique = `E2E-dress-${stamp}`;
    const renamed = `E2E-renamed-${stamp}`;

    try {
      await login(page);
      await page.goto("/catalog/");

      // 1. Upload with name modal.
      await uploadDress(page, unique);
      await expect(page.getByText(unique, { exact: true }).first()).toBeVisible({
        timeout: 10_000,
      });

      // 2. Search filter — type the unique prefix, only our dress matches.
      await page.getByTestId("dress-search").fill(unique);
      await expect(page.getByText(unique, { exact: true }).first()).toBeVisible();

      // 3. Rename — tap tile, change name, save.
      await page.getByRole("button", { name: new RegExp(`^Edit ${unique}$`) }).click();
      const editInput = page.getByTestId("edit-name-input");
      await editInput.fill(renamed);
      await page.getByRole("button", { name: /^Save$/ }).click();
      await expect(page.getByTestId("edit-name-input")).toHaveCount(0);

      // Clear old filter, filter by new name.
      await page.getByTestId("dress-search").fill("");
      await page.getByTestId("dress-search").fill(renamed);
      await expect(page.getByText(renamed, { exact: true }).first()).toBeVisible();
    } finally {
      await deleteDressByName(page, renamed).catch(() => {});
      await deleteDressByName(page, unique).catch(() => {});
    }
  });

  test("validation: empty name blocks save", async ({ page }) => {
    await login(page);
    await page.goto("/catalog/");

    await page.locator('[data-testid="catalog-file-input"]').setInputFiles({
      name: "invalid.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });

    // Modal opens; leave name empty; Save → inline error; modal stays open.
    await expect(page.getByTestId("pending-name-input")).toBeVisible();
    await page.getByRole("button", { name: /^Save$/ }).click();
    await expect(page.getByText(/name must be 1–60/i)).toBeVisible();
    await expect(page.getByTestId("pending-name-input")).toBeVisible();

    // Escape via Skip all.
    await page.getByRole("button", { name: /^Skip all$/ }).click();
    await expect(page.getByTestId("pending-name-input")).toHaveCount(0);
  });
});
