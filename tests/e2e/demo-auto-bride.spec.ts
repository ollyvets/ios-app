import { test, expect } from "@playwright/test";

// Slice 6: demo users get a real Supabase auth session + pre-seeded
// Demo Bride + 3 placeholder dresses. This E2E walks the full flow
// short of actually generating — validate-demo-pin doesn't deduct
// credits on validation (only on Generate), so re-runs are free.
//
// Staging fixture: DEMO1234 has 10 credits; the synthetic auth user +
// seeds are created idempotently on first validation.
const DEMO_PIN = "DEMO1234";

test.describe("Slice 6 — demo auto-bride", () => {
  test("PIN → home → brides → Demo Bride → tryon picker", async ({ page }) => {
    // 1. Enter demo PIN.
    await page.goto("/demo/");
    await expect(page.getByPlaceholder("Enter PIN code")).toBeVisible();
    await page.getByPlaceholder("Enter PIN code").fill(DEMO_PIN);
    await page.getByRole("button", { name: /^Enter$/ }).click();

    // 2. Lands on /home with a real session (no "Login required" redirect).
    await expect(page).toHaveURL(/\/home\/?$/, { timeout: 15_000 });

    // 3. Brides list contains the pre-seeded Demo Bride.
    await page.goto("/brides/");
    const demoBrideRow = page.getByRole("button", { name: /Demo Bride/ });
    await expect(demoBrideRow).toBeVisible({ timeout: 10_000 });
    await demoBrideRow.click();

    // 4. Bride detail shows the placeholder photo — Try-on CTA enables.
    await expect(page).toHaveURL(/\/brides\/[0-9a-f-]+\/?$/, { timeout: 8_000 });
    await expect(page.locator("body")).toContainText("Photos · 1 / 3", { timeout: 10_000 });

    const cta = page.getByTestId("start-tryon");
    await expect(cta).toBeEnabled({ timeout: 8_000 });
    await cta.click();

    // 5. Tryon picker lists the three seeded dresses.
    await expect(page).toHaveURL(/\/tryon\/?$/, { timeout: 8_000 });
    await expect(page.locator("body")).toContainText("Demo Bride");
    await expect
      .poll(async () => page.getByTestId("tryon-dress-tile").count(), { timeout: 10_000 })
      .toBeGreaterThanOrEqual(3);
  });
});
