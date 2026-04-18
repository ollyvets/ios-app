"use client";

import { ButtonHTMLAttributes, forwardRef } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "ghost" | "danger";
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = "primary", loading, children, disabled, className = "", ...props }, ref) => {
    const base =
      "h-[52px] rounded-[var(--radius-btn)] text-base font-semibold flex items-center justify-center gap-2 transition-all duration-150 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed active:scale-[0.98]";

    const variants = {
      primary: "w-full bg-accent text-white border-none mt-2",
      ghost: "h-12 border-[1.5px] border-border bg-transparent text-text-primary flex-1",
      danger: "h-12 bg-danger text-white border-none flex-1",
    };

    return (
      <button
        ref={ref}
        className={`${base} ${variants[variant]} ${className}`}
        disabled={disabled || loading}
        {...props}
      >
        {loading && (
          <span className="w-5 h-5 border-[2.5px] border-white border-r-white/40 border-b-white/40 rounded-full animate-spin" />
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = "Button";
