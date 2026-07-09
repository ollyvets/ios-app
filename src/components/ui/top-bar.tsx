"use client";

import { TopBarAvatar } from "./top-bar-avatar";

interface TopBarProps {
  title: string;
  backLabel?: string;
  onBack?: () => void;
  rightLabel?: string;
  subtitle?: string;
  action?: React.ReactNode;
}

export function TopBar({ title, backLabel, onBack, subtitle, action }: TopBarProps) {
  return (
    <div className="min-h-[var(--topbar-h)] bg-surface border-b border-border flex items-center px-4 pt-safe pb-2 shrink-0 relative z-10">
      {backLabel && onBack ? (
        <>
          <button
            onClick={onBack}
            className="text-[15px] font-medium text-accent cursor-pointer mr-2"
          >
            ‹ {backLabel}
          </button>
          {subtitle && <span className="text-[13px] text-text-secondary">{subtitle}</span>}
        </>
      ) : (
        <span className="text-xl font-bold text-text-primary flex-1">{title}</span>
      )}
      <div className="ml-auto flex items-center gap-2.5">
        {action}
        <TopBarAvatar />
      </div>
    </div>
  );
}
