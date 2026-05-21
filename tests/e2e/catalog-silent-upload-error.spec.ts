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

// Parse the "N of 100 dresses" counter that catalog renders when dresses.length > 0.
// Returns 0 when the counter isn't present (empty catalog).
async function readDressCount(page: Page): Promise<number> {
  const counter = page.getByText(/of 100 dresses/).first();
  if ((await counter.count()) === 0) return 0;
  const text = (await counter.textContent()) ?? "";
  const match = text.match(/(\d+)\s+of/);
  return match ? parseInt(match[1], 10) : 0;
}

test.describe("catalog-silent-upload-error regression", () => {
  test.skip(!haveCreds, "STAGING_TEST_USER_EMAIL / _PASSWORD not set");

  test("failed storage upload surfaces error and does not create an orphan row", async ({
    page,
  }) => {
    await login(page);
    await page.goto("/catalog/");

    // domcontentloaded is enough — networkidle can hang if anything is
    // long-polling (e.g. supabase-js realtime).
    await page.waitForLoadState("domcontentloaded");
    const countBefore = await readDressCount(page);

    // Simulate a transient storage failure — the original bug symptom.
    // Predicate catch-all + substring filter; the service worker used to
    // wrap /storage/ requests so page.route couldn't see them — fixed in
    // public/sw.js by adding /storage/ to the network-bypass list.
    const interceptedUrls: string[] = [];
    await page.route(
      () => true,
      (route) => {
        const req = route.request();
        const method = req.method();
        const url = req.url();
        if (
          url.includes("/storage/v1/") &&
          url.includes("/dresses") &&
          (method === "POST" || method === "PUT")
        ) {
          interceptedUrls.push(`${method} ${url}`);
          return route.fulfill({
            status: 403,
            contentType: "application/json",
            body: JSON.stringify({ error: "simulated storage failure" }),
          });
        }
        return route.continue();
      }
    );

    // Feature A: every upload now goes through a "Name this dress" modal
    // queue. Pick the file, fill a name, click Save to trigger the upload.
    await page.locator('[data-testid="catalog-file-input"]').setInputFiles({
      name: "fail.png",
      mimeType: "image/png",
      buffer: TINY_PNG,
    });
    await page.getByTestId("pending-name-input").fill("regression-dress");
    await page.getByRole("button", { name: /^Save$/ }).click();

    // Fix contract (fails on main before fix):
    // (1) the intercept fires (regression guard: if this stops firing, the
    //     test is silently lying).
    await expect.poll(() => interceptedUrls.length, { timeout: 10_000 }).toBeGreaterThan(0);

    // (2) an error is surfaced in the UI after the modal advances past
    //     the failed file.
    await expect(page.locator("body")).toContainText(/upload failed/i, { timeout: 10_000 });

    // (3) reload to pass any client-side state and confirm no orphan was written.
    await page.unrouteAll();
    await page.reload();
    await page.waitForLoadState("domcontentloaded");
    const countAfter = await readDressCount(page);
    expect(countAfter).toBe(countBefore);
  });
});
