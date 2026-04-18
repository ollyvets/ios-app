import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3000);
const BASE_URL = process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`;
const IS_CI = !!process.env.CI;

export default defineConfig({
  testDir: "./tests/e2e",
  // Visual baselines are generated on macOS; Linux CI would mismatch. Visual runs
  // locally on macOS only until Week 3 decides on Linux baselines.
  testIgnore: IS_CI ? ["**/visual.spec.ts"] : [],
  fullyParallel: !IS_CI,
  forbidOnly: IS_CI,
  retries: IS_CI ? 1 : 0,
  workers: IS_CI ? 1 : undefined,
  reporter: IS_CI ? [["github"], ["html", { open: "never" }]] : "list",
  timeout: 30_000,
  expect: {
    timeout: 5_000,
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.01,
      threshold: 0.2,
    },
  },
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    video: IS_CI ? "retain-on-failure" : "off",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["iPhone 14"], browserName: "chromium" },
    },
    // webkit intentionally deferred to Week 3 per plan risks table.
  ],
  webServer: process.env.E2E_SKIP_WEBSERVER
    ? undefined
    : {
        command: "npm run dev",
        port: PORT,
        reuseExistingServer: !IS_CI,
        timeout: 120_000,
      },
});
