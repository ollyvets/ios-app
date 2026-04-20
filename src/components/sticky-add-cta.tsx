"use client";

// Full-width primary CTA pinned just above the bottom nav. Used on list
// screens (Catalog, Brides) so the "add" action is always one tap away and
// unambiguous, replacing the easy-to-miss top-right + icon.
//
// The dock sits above the 80px bottom nav via `bottom-[var(--nav-h)]`, with a
// soft gradient behind the button so the last row of the list stays legible.
// List scroll areas should add enough bottom padding (pb-24) so content isn't
// hidden behind the CTA.

import { Plus } from "lucide-react";
import type { ReactNode } from "react";

export function StickyAddCTA({
  onClick,
  label,
  icon = <Plus size={18} />,
  testId,
  disabled,
}: {
  onClick: () => void;
  label: string;
  icon?: ReactNode;
  testId?: string;
  disabled?: boolean;
}) {
  return (
    <div className="fixed left-0 right-0 bottom-[var(--nav-h)] px-4 pt-6 pb-3 z-40 pointer-events-none bg-gradient-to-t from-bg via-bg/85 to-transparent">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        data-testid={testId}
        className="pointer-events-auto w-full h-12 rounded-[var(--radius-btn)] bg-accent text-white text-[15px] font-semibold flex items-center justify-center gap-2 shadow-[0_6px_18px_rgba(201,132,127,0.35)] border-none cursor-pointer active:scale-[0.98] transition-transform disabled:opacity-60 disabled:cursor-not-allowed"
      >
        {icon}
        {label}
      </button>
    </div>
  );
}
