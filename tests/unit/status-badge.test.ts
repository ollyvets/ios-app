import { describe, it, expect } from "vitest";
import { fittingStatusBadge, formatLookCount, fittingListSubtitle } from "@/lib/status-badge";

describe("fittingStatusBadge", () => {
  it("maps every FittingStatus to a badge", () => {
    expect(fittingStatusBadge("processing").tone).toBe("info");
    expect(fittingStatusBadge("partial_failed").tone).toBe("warn");
    expect(fittingStatusBadge("failed").tone).toBe("error");
    expect(fittingStatusBadge("completed").tone).toBe("success");
    expect(fittingStatusBadge("deleted").tone).toBe("neutral");
  });
});

describe("formatLookCount", () => {
  it("uses singular for 1", () => {
    expect(formatLookCount(1)).toBe("1 look");
  });

  it("uses plural for 0, 2, many", () => {
    expect(formatLookCount(0)).toBe("0 looks");
    expect(formatLookCount(2)).toBe("2 looks");
    expect(formatLookCount(10)).toBe("10 looks");
  });
});

describe("fittingListSubtitle", () => {
  it("adds Processing suffix when in progress", () => {
    expect(fittingListSubtitle("processing", 3)).toBe("3 looks · Processing...");
  });

  it("adds Partial suffix on partial failure", () => {
    expect(fittingListSubtitle("partial_failed", 2)).toBe("2 looks · Partial");
  });

  it("adds Failed suffix on full failure", () => {
    expect(fittingListSubtitle("failed", 0)).toBe("0 looks · Failed");
  });

  it("no suffix for completed fittings", () => {
    expect(fittingListSubtitle("completed", 5)).toBe("5 looks");
  });
});
