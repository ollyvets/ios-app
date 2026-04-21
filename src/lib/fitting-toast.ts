import type { FittingStatus } from "./types/database";

export type ToastKind = "success" | "warning" | "error";

export type ToastDecision = { kind: "none" } | { kind: ToastKind; message: string };

export function decideFittingToast(opts: {
  newStatus: FittingStatus;
  wasActive: boolean;
  deleted: boolean;
  onFittingPage: boolean;
}): ToastDecision {
  if (!opts.wasActive) return { kind: "none" };
  if (opts.deleted) return { kind: "none" };
  if (opts.onFittingPage) return { kind: "none" };
  if (opts.newStatus === "completed") {
    return { kind: "success", message: "Your fitting is ready" };
  }
  if (opts.newStatus === "partial_failed") {
    return { kind: "warning", message: "Some looks failed — credits refunded" };
  }
  if (opts.newStatus === "failed") {
    return { kind: "error", message: "Fitting failed — credits refunded" };
  }
  return { kind: "none" };
}
