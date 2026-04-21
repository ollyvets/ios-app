import { describe, it, expect } from "vitest";
import { decideFittingToast } from "@/lib/fitting-toast";

describe("decideFittingToast", () => {
  const base = { wasActive: true, deleted: false, onFittingPage: false };

  it("fires success on completed", () => {
    expect(decideFittingToast({ ...base, newStatus: "completed" })).toEqual({
      kind: "success",
      message: "Your fitting is ready",
    });
  });

  it("fires warning on partial_failed", () => {
    expect(decideFittingToast({ ...base, newStatus: "partial_failed" })).toEqual({
      kind: "warning",
      message: "Some looks failed — credits refunded",
    });
  });

  it("fires error on failed", () => {
    expect(decideFittingToast({ ...base, newStatus: "failed" })).toEqual({
      kind: "error",
      message: "Fitting failed — credits refunded",
    });
  });

  it("does not fire when the fitting was never tracked as active", () => {
    expect(decideFittingToast({ ...base, wasActive: false, newStatus: "completed" })).toEqual({
      kind: "none",
    });
  });

  it("does not fire when the user is already on that fitting page", () => {
    expect(decideFittingToast({ ...base, onFittingPage: true, newStatus: "completed" })).toEqual({
      kind: "none",
    });
  });

  it("does not fire when the fitting was deleted mid-flight", () => {
    expect(decideFittingToast({ ...base, deleted: true, newStatus: "completed" })).toEqual({
      kind: "none",
    });
  });

  it("does not fire on processing updates", () => {
    expect(decideFittingToast({ ...base, newStatus: "processing" })).toEqual({ kind: "none" });
  });

  it("does not fire on deleted status", () => {
    expect(decideFittingToast({ ...base, newStatus: "deleted" })).toEqual({ kind: "none" });
  });
});
