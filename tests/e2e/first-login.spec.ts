import { test, expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const email = process.env.STAGING_TEST_USER_EMAIL;
const password = process.env.STAGING_TEST_USER_PASSWORD;
const supabaseUrl = process.env.STAGING_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRole = process.env.STAGING_SUPABASE_SERVICE_ROLE;
const haveCreds = !!email && !!password && !!supabaseUrl && !!serviceRole;

// Helper: flip onboarded_at to null or now() on the staging test salon,
// so each test can simulate "first login" vs "repeat login" deterministically.
// Uses the service-role key (CI secret) — never call this from app code.
async function setOnboardedAt(value: string | null) {
  const admin = createClient(supabaseUrl!, serviceRole!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  // The salon id equals the auth user id (id column mirrors auth.users.id).
  // We look up by auth email first to avoid hardcoding a UUID.
  const { data: userList } = await admin.auth.admin.listUsers();
  const target = userList?.users.find((u) => u.email === email);
  if (!target) throw new Error(`Staging test user ${email} not found`);
  const { error } = await admin
    .from("salon_profiles")
    .update({ onboarded_at: value })
    .eq("id", target.id);
  if (error) throw new Error(`Could not update onboarded_at: ${error.message}`);
}

async function fillLogin(page: Page) {
  await page.goto("/login/");
  await page.getByPlaceholder("Login").fill(email!);
  await page.getByPlaceholder("Password").fill(password!);
  await page.getByRole("button", { name: /log in/i }).click();
}

test.describe("first-login onboarding", () => {
  test.skip(!haveCreds, "STAGING_* credentials not set");

  test("first login → /settings with banner; Continue → /home; second login → /home directly", async ({
    page,
  }) => {
    // 1. Mark salon as not onboarded.
    await setOnboardedAt(null);

    try {
      // 2. Log in — should land on /settings, not /home.
      await fillLogin(page);
      await expect(page).toHaveURL(/\/settings\/?$/, { timeout: 10_000 });

      // 3. Welcome banner + Quick-start "Add your first dress" visible.
      await expect(page.getByTestId("welcome-banner")).toBeVisible();
      await expect(page.getByTestId("first-run-add-dress")).toBeVisible();

      // 4. Tap Continue → stamps onboarded_at and navigates to /home.
      const cta = page.getByTestId("continue-to-home");
      await expect(cta).toBeVisible();
      await cta.click();
      await expect(page).toHaveURL(/\/home\/?$/, { timeout: 10_000 });

      // 5. Log back in; onboarded_at is set now, so no welcome banner path.
      //    Quickest way to verify: sign out from Profile, then log in again.
      await page.goto("/settings/");
      await expect(page.getByTestId("welcome-banner")).toHaveCount(0);

      // Second-login check: clear session and log in fresh.
      await page.context().clearCookies();
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
      await fillLogin(page);
      await expect(page).toHaveURL(/\/home\/?$/, { timeout: 10_000 });
    } finally {
      // Leave the staging salon onboarded so other tests run in the normal mode.
      await setOnboardedAt(new Date().toISOString()).catch(() => {
        /* best effort */
      });
    }
  });
});
