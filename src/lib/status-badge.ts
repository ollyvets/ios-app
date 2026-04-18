import type { FittingStatus } from "@/lib/types/database";

export type StatusBadge = {
  label: string;
  tone: "neutral" | "info" | "warn" | "error" | "success";
};

export function fittingStatusBadge(status: FittingStatus): StatusBadge {
  switch (status) {
    case "processing":
      return { label: "Processing...", tone: "info" };
    case "partial_failed":
      return { label: "Partial", tone: "warn" };
    case "failed":
      return { label: "Failed", tone: "error" };
    case "completed":
      return { label: "Completed", tone: "success" };
    case "deleted":
      return { label: "Deleted", tone: "neutral" };
  }
}

export function formatLookCount(count: number): string {
  return `${count} look${count === 1 ? "" : "s"}`;
}

export function fittingListSubtitle(status: FittingStatus, imageCount: number): string {
  const base = formatLookCount(imageCount);
  switch (status) {
    case "processing":
      return `${base} · Processing...`;
    case "partial_failed":
      return `${base} · Partial`;
    case "failed":
      return `${base} · Failed`;
    default:
      return base;
  }
}
