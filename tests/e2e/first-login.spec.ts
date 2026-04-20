import { test, expect, type Page } from "@playwright/test";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const email = process.env.STAGING_TEST_USER_EMAIL;
const password = process.env.STAGING_TEST_USER_PASSWORD;
const supabaseUrl = process.env.STAGING_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRole = process.env.STAGING_SUPABASE_SERVICE_ROLE;
const haveCreds = !!email && !!password && !!supabaseUrl && !!serviceRole;

function admin(): SupabaseClient {
  return createClient(supabaseUrl!, serviceRole!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function getSalonId(): Promise<string> {
  const { data } = await admin().auth.admin.listUsers();
  const target = data?.users.find((u) => u.email === email);
  if (!target) throw new Error(`Staging test user ${email} not found`);
  return target.id;
}

// Helper: flip onboarded_at to null or now() on the staging test salon,
// so each test can simulate "first login" vs "repeat login" deterministically.
// Uses the service-role key (CI secret) — never call this from app code.
async function setOnboardedAt(value: string | null) {
  const salonId = await getSalonId();
  const { error } = await admin()
    .from("salon_profiles")
    .update({ onboarded_at: value })
    .eq("id", salonId);
  if (error) throw new Error(`Could not update onboarded_at: ${error.message}`);
}

// Soft-delete all non-deleted dresses + brides for this salon so the
// adaptive quick-start sees a zero count. Uses soft-delete (deleted_at) so
// we don't trip RLS or cascade into fittings.
async function clearDressesAndBrides() {
  const salonId = await getSalonId();
  const now = new Date().toISOString();
  const a = admin();
  const [d, b] = await Promise.all([
    a.from("dresses").update({ deleted_at: now }).eq("salon_id", salonId).is("deleted_at", null),
    a.from("brides").update({ deleted_at: now }).eq("salon_id", salonId).is("deleted_at", null),
  ]);
  if (d.error) throw new Error(`clearDresses: ${d.error.message}`);
  if (b.error) throw new Error(`clearBrides: ${b.error.message}`);
}

// Seed a single dress row (no storage upload — image_path is a placeholder).
// The UI only checks the count via app-level queries, so a bare DB row is
// enough to push the adaptive quick-start into state 2.
async function seedOneDress() {
  const salonId = await getSalonId();
  const { error } = await admin()
    .from("dresses")
    .insert({
      salon_id: salonId,
      image_path: `${salonId}/e2e-seed-${Date.now()}.jpg`,
      name: "E2E seed dress",
    });
  if (error) throw new Error(`seedOneDress: ${error.message}`);
}

async function fillLogin(page: Page) {
  await page.goto("/login/");
  await page.getByPlaceholder("Login").fill(email!);
  await page.getByPlaceholder("Password").fill(password!);
  await page.getByRole("button", { name: /log in/i }).click();
}

test.describe("first-login onboarding", () => {
  test.skip(!haveCreds, "STAGING_* credentials not set");

  test("state 1 — no dresses: first login → /settings with 'Add your first dress'", async ({
    page,
  }) => {
    await clearDressesAndBrides();
    await setOnboardedAt(null);

    try {
      await fillLogin(page);
      await expect(page).toHaveURL(/\/settings\/?$/, { timeout: 10_000 });

      await expect(page.getByTestId("welcome-banner")).toBeVisible();
      await expect(page.getByTestId("welcome-banner")).toContainText(/Welcome to Bridal Studio/i);
      await expect(page.getByTestId("first-run-add-dress")).toBeVisible();
      await expect(page.getByTestId("first-run-add-bride")).toHaveCount(0);

      const cta = page.getByTestId("continue-to-home");
      await expect(cta).toBeVisible();
      await cta.click();
      await expect(page).toHaveURL(/\/home\/?$/, { timeout: 10_000 });

      // Onboarded_at is stamped — /settings should no longer show the banner.
      await page.goto("/settings/");
      await expect(page.getByTestId("welcome-banner")).toHaveCount(0);

      // Fresh login also lands on /home directly.
      await page.context().clearCookies();
      await page.evaluate(() => {
        localStorage.clear();
        sessionStorage.clear();
      });
      await fillLogin(page);
      await expect(page).toHaveURL(/\/home\/?$/, { timeout: 10_000 });
    } finally {
      await setOnboardedAt(new Date().toISOString()).catch(() => {
        /* best effort */
      });
    }
  });

  test("state 2 — has dresses, no brides: quick-start points to 'Add your first bride'", async ({
    page,
  }) => {
    await clearDressesAndBrides();
    await seedOneDress();
    await setOnboardedAt(null);

    try {
      await fillLogin(page);
      await expect(page).toHaveURL(/\/settings\/?$/, { timeout: 10_000 });

      await expect(page.getByTestId("welcome-banner")).toBeVisible();
      await expect(page.getByTestId("welcome-banner")).toContainText(
        /Great, your first dress is in/i
      );
      await expect(page.getByTestId("first-run-add-bride")).toBeVisible();
      await expect(page.getByTestId("first-run-add-dress")).toHaveCount(0);

      // Tapping the card routes to /brides/new.
      await page.getByTestId("first-run-add-bride").click();
      await expect(page).toHaveURL(/\/brides\/new\/?$/, { timeout: 15_000 });
    } finally {
      // Leave onboarded, so subsequent tests don't hit /settings on login.
      await setOnboardedAt(new Date().toISOString()).catch(() => {
        /* best effort */
      });
    }
  });
});
