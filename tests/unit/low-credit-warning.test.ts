import { describe, it, expect } from "vitest";
import { shouldWarnLowCredit } from "@/lib/low-credit-warning";

describe("shouldWarnLowCredit", () => {
  const base = { isDemo: false, lastWarnedAtLimit: null as number | null };

  it("fires when remaining is under 10%", () => {
    expect(shouldWarnLowCredit({ ...base, used: 91, limit: 100 })).toBe(true);
  });

  it("does not fire at exactly 10% remaining", () => {
    expect(shouldWarnLowCredit({ ...base, used: 90, limit: 100 })).toBe(false);
  });

  it("does not fire above 10% remaining", () => {
    expect(shouldWarnLowCredit({ ...base, used: 80, limit: 100 })).toBe(false);
  });

  it("does not fire when fully depleted (handled by hard-cap, not warning)", () => {
    expect(shouldWarnLowCredit({ ...base, used: 100, limit: 100 })).toBe(false);
  });

  it("does not fire for a zero-limit profile", () => {
    expect(shouldWarnLowCredit({ ...base, used: 0, limit: 0 })).toBe(false);
  });

  it("does not fire for demo users", () => {
    expect(shouldWarnLowCredit({ ...base, isDemo: true, used: 99, limit: 100 })).toBe(false);
  });

  it("does not re-fire when already warned at the same limit", () => {
    expect(shouldWarnLowCredit({ ...base, used: 99, limit: 100, lastWarnedAtLimit: 100 })).toBe(
      false
    );
  });

  it("re-fires after the limit grows (user bought more credits)", () => {
    expect(shouldWarnLowCredit({ ...base, used: 190, limit: 200, lastWarnedAtLimit: 100 })).toBe(
      true
    );
  });

  it("does not fire on a tiny limit where remaining is 1 but ratio > 10%", () => {
    // limit 5, used 4, remaining 1 → 20% > 10% threshold
    expect(shouldWarnLowCredit({ ...base, used: 4, limit: 5 })).toBe(false);
  });

  it("fires on a tiny limit when ratio is under threshold", () => {
    // limit 20, used 19, remaining 1 → 5% < 10%
    expect(shouldWarnLowCredit({ ...base, used: 19, limit: 20 })).toBe(true);
  });
});
