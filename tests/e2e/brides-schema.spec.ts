import { test } from "@playwright/test";

test.describe("brides-schema", () => {
  test.skip("UI coverage arrives in Slice 2 (brides CRUD)", () => {
    // Slice 1 is schema + types + edge fn only — no UI, no E2E surface.
    // Real E2E coverage lands in tests/e2e/brides.spec.ts from Slice 2 onward.
  });
});
