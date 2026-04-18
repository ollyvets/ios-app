import { test, expect } from "@playwright/test";

test.describe("visual regression (Week 1 baseline)", () => {
  test("login page matches baseline", async ({ page }) => {
    await page.goto("/login/");
    await page.waitForLoadState("networkidle");
    // Mask dynamic timestamps and animated shimmer regions.
    await expect(page).toHaveScreenshot("login.png", {
      fullPage: true,
      animations: "disabled",
    });
  });

  test("demo page matches baseline", async ({ page }) => {
    await page.goto("/demo/");
    await page.waitForLoadState("networkidle");
    await expect(page).toHaveScreenshot("demo.png", {
      fullPage: true,
      animations: "disabled",
    });
  });
});
