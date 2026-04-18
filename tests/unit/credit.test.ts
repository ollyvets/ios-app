import { describe, it, expect } from "vitest";
import { creditsRemaining, hasCredits, usagePercent, canReserve } from "@/lib/credit";

describe("credit math", () => {
  describe("creditsRemaining", () => {
    it("returns the difference between limit and used", () => {
      expect(creditsRemaining({ tryons_limit: 10, tryons_used: 3 })).toBe(7);
    });

    it("floors at zero when used exceeds limit", () => {
      expect(creditsRemaining({ tryons_limit: 5, tryons_used: 9 })).toBe(0);
    });

    it("returns zero for a brand-new salon with limit 0", () => {
      expect(creditsRemaining({ tryons_limit: 0, tryons_used: 0 })).toBe(0);
    });
  });

  describe("hasCredits", () => {
    it("returns true when credits remain", () => {
      expect(hasCredits({ tryons_limit: 10, tryons_used: 0 })).toBe(true);
    });

    it("returns false when used has hit limit", () => {
      expect(hasCredits({ tryons_limit: 5, tryons_used: 5 })).toBe(false);
    });

    it("respects the needed-credits parameter", () => {
      const profile = { tryons_limit: 10, tryons_used: 8 };
      expect(hasCredits(profile, 2)).toBe(true);
      expect(hasCredits(profile, 3)).toBe(false);
    });
  });

  describe("canReserve", () => {
    it("allows reservation when capacity permits", () => {
      expect(canReserve({ tryons_limit: 10, tryons_used: 5 }, 3)).toBe(true);
    });

    it("blocks reservation that would exceed limit", () => {
      expect(canReserve({ tryons_limit: 10, tryons_used: 8 }, 3)).toBe(false);
    });

    it("treats zero-count reservation as invalid", () => {
      expect(canReserve({ tryons_limit: 10, tryons_used: 0 }, 0)).toBe(false);
      expect(canReserve({ tryons_limit: 10, tryons_used: 0 }, -1)).toBe(false);
    });
  });

  describe("usagePercent", () => {
    it("returns 0 for no usage", () => {
      expect(usagePercent({ tryons_limit: 10, tryons_used: 0 })).toBe(0);
    });

    it("returns 100 at full usage", () => {
      expect(usagePercent({ tryons_limit: 10, tryons_used: 10 })).toBe(100);
    });

    it("caps at 100 when over-used (data anomaly)", () => {
      expect(usagePercent({ tryons_limit: 10, tryons_used: 15 })).toBe(100);
    });

    it("returns 0 for a zero-limit profile", () => {
      expect(usagePercent({ tryons_limit: 0, tryons_used: 0 })).toBe(0);
    });
  });
});
