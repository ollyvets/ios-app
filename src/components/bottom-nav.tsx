"use client";

import { usePathname, useRouter } from "next/navigation";
import { Home, ShoppingBag, Camera, Sparkles, Settings } from "lucide-react";

const tabs = [
  { path: "/home", label: "Home", icon: Home },
  { path: "/catalog", label: "Catalog", icon: ShoppingBag },
  { path: "/tryon", label: "Try-On", icon: Camera },
  { path: "/fittings", label: "Fittings", icon: Sparkles },
  { path: "/settings", label: "Settings", icon: Settings },
];

export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();

  return (
    <nav className="fixed bottom-0 left-0 right-0 h-[var(--nav-h)] bg-surface border-t border-border flex items-start pt-2 z-50 pb-safe">
      {tabs.map((tab) => {
        const active = pathname.startsWith(tab.path);
        return (
          <button
            key={tab.path}
            onClick={() => router.push(tab.path)}
            className="flex-1 flex flex-col items-center gap-1 cursor-pointer relative py-1 bg-transparent border-none"
          >
            {active && (
              <span className="absolute -top-2 left-1/2 -translate-x-1/2 w-6 h-[3px] bg-accent rounded-b-[3px]" />
            )}
            <tab.icon
              size={22}
              className={active ? "text-accent" : "text-text-tertiary"}
            />
            <span
              className={`text-[10px] font-medium ${
                active ? "text-accent" : "text-text-tertiary"
              }`}
            >
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
