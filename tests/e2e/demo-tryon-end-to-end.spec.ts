import { test, expect } from "@playwright/test";

// Slice 2 (audit CRITICAL #2): demo Generate is unified on auth_user_id.
// Before this slice, generate-fitting set fittings.salon_id = demo_pins.id
// while validate-demo-pin keyed brides on auth_user_id, so the bride lookup
// returned zero rows and (if it had succeeded) the FK on fittings.salon_id
// would have rejected the INSERT — demo Generate was end-to-end broken.
//
// This test walks the full flow through Generate to confirm:
//   1. The bride lookup succeeds (validates the salon_id = auth_user_id fix
//      in generate-fitting's demo branch).
//   2. The fitting INSERT passes the FK to salon_profiles(id).
//   3. Browser polling on /fittings/[id]/ progresses the fitting through
//      processing → completed (validates poll-tryon's user-JWT auth gate
//      from Slice 1 + the demo refund-by-auth_user_id lookup from Slice 2).
//
// Staging runs with OPENAI_MOCK=1, so each fitting_image gets a 1×1
// transparent PNG and finalizes in seconds — no real OpenAI spend.
//
// CI gating: deploy-staging-functions.yml only fires on push to main, so
// PR CI runs against staging with pre-Slice-2 edge functions (where demo
// Generate is broken). Skip this spec on PR CI; let it run on main CI
// where staging has the new code, and locally where developers can run
// manually post-deploy. Source-level reasoning + the source code review
// covers PR-time correctness.
const DEMO_PIN = "DEMO1234";
const SKIP_REASON =
  "Slice 2 E2E requires staging to have Slice 2 edge fns deployed; only runs on main";
const skipOnPrCi = !!process.env.CI && process.env.GITHUB_EVENT_NAME === "pull_request";

test.describe("Slice 2 — demo Generate end-to-end", () => {
  test.skip(skipOnPrCi, SKIP_REASON);

  test("PIN → bride → dress → Generate → fitting completes", async ({ page }) => {
    // 1. Enter demo PIN.
    await page.goto("/demo/");
    await page.getByPlaceholder("Enter PIN code").fill(DEMO_PIN);
    await page.getByRole("button", { name: /^Enter$/ }).click();
    await expect(page).toHaveURL(/\/home\/?$/, { timeout: 15_000 });

    // 2. Pick the pre-seeded bride.
    await page.goto("/brides/");
    const firstBride = page.getByTestId("bride-row").first();
    await expect(firstBride).toBeVisible({ timeout: 10_000 });
    await firstBride.click();
    await expect(page).toHaveURL(/\/brides\/[0-9a-f-]+\/?$/, { timeout: 8_000 });

    // 3. Tap Try-on; lands on the dress picker with the seeded dresses.
    const cta = page.getByTestId("start-tryon");
    await expect(cta).toBeEnabled({ timeout: 8_000 });
    await cta.click();
    await expect(page).toHaveURL(/\/tryon\/?$/, { timeout: 8_000 });

    // 4. Pick the first dress tile (validate-demo-pin seeds three).
    const firstDress = page.getByTestId("tryon-dress-tile").first();
    await expect(firstDress).toBeVisible({ timeout: 10_000 });
    await firstDress.click();

    // 5. Generate. Pre-Slice-2 this returned "Invalid bride" or FK-violated.
    //    Post-Slice-2 it should land on /fittings/[id]/.
    await page.getByRole("button", { name: /^Generate/ }).click();
    await expect(page).toHaveURL(/\/fittings\/[0-9a-f-]+\/?$/, { timeout: 15_000 });

    // 6. Wait for the fitting to complete. fitting-details renders each
    //    completed image as <img alt="Fitting look N" />; the element
    //    appears only once the row flips to status='completed' and the
    //    signed URL resolves. With OPENAI_MOCK=1 the worker finalizes in
    //    seconds; browser polls every 5s. Allow up to 60s for staging
    //    round-trip + fan-out + signing.
    const resultImg = page.locator('img[alt^="Fitting look"]').first();
    await expect(resultImg).toBeVisible({ timeout: 60_000 });
  });
});
