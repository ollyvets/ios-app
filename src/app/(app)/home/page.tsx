"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { TopBar } from "@/components/ui/top-bar";
import { ArrowRight } from "lucide-react";

const cards = [
  {
    id: "brides",
    path: "/brides",
    emoji: "♡",
    title: "Brides",
    sub: "Manage your bride list",
  },
  {
    id: "catalog",
    path: "/catalog",
    emoji: "👗",
    title: "Catalog",
    sub: "Manage your dress library",
  },
  {
    id: "fittings",
    path: "/fittings",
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
        <button
          onClick={() => router.push("/brides/")}
          data-testid="home-start-fitting-cta"
          aria-label="Start a fitting — pick a bride"
          className="relative w-full rounded-[var(--radius-card)] p-5 pr-6 mb-4 text-left bg-gradient-to-br from-accent to-[#b46e69] text-white border-none cursor-pointer overflow-hidden shadow-[0_10px_24px_rgba(201,132,127,0.35)] transition-transform active:scale-[0.99]"
        >
          <span className="absolute top-3 right-4 text-[40px] opacity-25 leading-none pointer-events-none select-none">
            ✨
          </span>
          <div className="text-[17px] font-extrabold">Start a fitting</div>
          <div className="text-[13px] opacity-90 mt-0.5 leading-snug max-w-[220px]">
            Pick a bride and try dresses on her photo
          </div>
          <div className="mt-3.5 inline-flex items-center gap-1.5 bg-white text-accent font-semibold text-[14px] rounded-[10px] px-3.5 py-2">
            Choose a bride <ArrowRight size={15} />
          </div>
        </button>

        {cards.map((card) => (
          <button
            key={card.id}
            onClick={() => router.push(card.path)}
            data-testid={`home-card-${card.id}`}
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
