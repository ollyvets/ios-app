import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "jsdom",
    globals: true,
    include: ["tests/unit/**/*.test.{ts,tsx}", "src/**/*.test.{ts,tsx}"],
    exclude: ["node_modules", ".next", "out", "tests/e2e", "supabase"],
    setupFiles: ["tests/unit/setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html", "lcov"],
      // Only gate coverage on lib files that have corresponding unit tests in Week 1.
      // Week 3 expands this to all of src/lib/** and adds thresholds (70/70/70/60).
      include: ["src/lib/credit.ts", "src/lib/status-badge.ts"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
