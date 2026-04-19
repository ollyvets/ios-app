"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { TopBar } from "@/components/ui/top-bar";
import { ShoppingBag, Camera, Sparkles, Heart } from "lucide-react";

// Brides card is temporarily here until Slice 5 swaps the bottom nav.
const cards = [
  {
    id: "catalog",
    path: "/catalog",
    icon: ShoppingBag,
    emoji: "👗",
    title: "Catalog",
    sub: "Manage your dress library",
  },
  {
    id: "brides",
    path: "/brides",
    icon: Heart,
    emoji: "♡",
    title: "Brides",
    sub: "Manage brides and their photos",
  },
  {
    id: "tryon",
    path: "/tryon",
    icon: Camera,
    emoji: "📸",
    title: "Start New Try-On",
    sub: "Generate AI fitting looks",
  },
  {
    id: "fittings",
    path: "/fittings",
    icon: Sparkles,
    emoji: "✨",
    title: "Fittings",
    sub: "View generated results",
  },
];

export default function HomePage() {
  const router = useRouter();
  const { profile, isDemo } = useAuth();

  const remaining = profile ? profile.tryons_limit - profile.tryons_used : null;

  return (
    <>
      <TopBar title={`Good morning, ${profile?.salon_name || "Studio"}`} />
      <div className="flex-1 overflow-y-auto scrollbar-hide p-4 pb-4">
        {cards.map((card) => (
          <button
            key={card.id}
            onClick={() => router.push(card.path)}
            className="w-full bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-5 pl-4 mb-3 flex items-center gap-4 cursor-pointer border-l-4 border-l-accent transition-transform active:scale-[0.98] active:shadow-none text-left border-y-0 border-r-0"
          >
            <div className="w-12 h-12 bg-accent-light rounded-xl flex items-center justify-center text-2xl shrink-0">
              {card.emoji}
            </div>
            <div>
              <div className="text-base font-semibold text-text-primary">{card.title}</div>
              <div className="text-[13px] text-text-secondary mt-0.5">{card.sub}</div>
            </div>
            <div className="ml-auto text-base text-text-tertiary">›</div>
          </button>
        ))}

        {remaining !== null && !isDemo && (
          <p className="text-[13px] text-text-tertiary text-center mt-2">
            Try-ons left: {remaining}
          </p>
        )}
      </div>
    </>
  );
}
