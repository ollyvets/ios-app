"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import type { Bride } from "@/lib/types/database";

export default function BridesListPage() {
  const router = useRouter();
  const { user, isDemo } = useAuth();
  const [brides, setBrides] = useState<Bride[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("");

  const salonId = user?.id;

  const fetchBrides = useCallback(async () => {
    if (!salonId) return;
    const { data } = await supabase
      .from("brides")
      .select("*")
      .eq("salon_id", salonId)
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    setBrides(data || []);
    setLoading(false);
  }, [salonId]);

  useEffect(() => {
    fetchBrides();
  }, [fetchBrides]);

  const filtered = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return brides;
    return brides.filter((b) => b.name.toLowerCase().includes(q));
  }, [brides, filter]);

  if (isDemo) {
    return (
      <>
        <TopBar title="Brides" />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-3">
          <div className="text-6xl text-text-tertiary">♡</div>
          <p className="text-sm text-text-secondary max-w-[260px]">
            Brides management is not available in demo mode.
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <TopBar
        title="Brides"
        action={
          <button
            onClick={() => router.push("/brides/new")}
            aria-label="Add bride"
            className="text-[26px] font-normal text-accent cursor-pointer bg-transparent border-none leading-none"
          >
            +
          </button>
        }
      />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4">
        {loading ? (
          <>
            {[1, 2, 3].map((i) => (
              <div key={i} className="animate-shimmer rounded-xl h-[72px] mb-2.5" />
            ))}
          </>
        ) : brides.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-16 text-center gap-3">
            <div className="w-16 h-16 rounded-full bg-accent-light text-accent flex items-center justify-center text-2xl">
              ♡
            </div>
            <p className="text-base font-semibold text-text-primary">No brides yet</p>
            <p className="text-sm text-text-secondary max-w-[260px] leading-relaxed mb-2">
              Add your first bride to start creating try-ons for her.
            </p>
            <button
              onClick={() => router.push("/brides/new")}
              className="h-[44px] px-5 rounded-[var(--radius-btn)] bg-accent text-white text-[15px] font-semibold cursor-pointer"
            >
              Add bride
            </button>
          </div>
        ) : (
          <>
            <input
              type="text"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Search by name…"
              aria-label="Search brides"
              className="w-full bg-surface border border-border rounded-[var(--radius-btn)] px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-tertiary mb-3 outline-none focus:border-accent"
            />

            {filtered.length === 0 ? (
              <p className="text-[13px] text-text-secondary text-center pt-6">
                No brides match &ldquo;{filter}&rdquo;.
              </p>
            ) : (
              filtered.map((bride) => (
                <button
                  key={bride.id}
                  onClick={() => router.push(`/brides/${bride.id}`)}
                  className="w-full bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-3 mb-2.5 flex items-center gap-3 cursor-pointer border-none text-left active:scale-[0.99] transition-transform"
                >
                  <div className="w-12 h-12 rounded-full bg-accent-light text-accent font-semibold flex items-center justify-center shrink-0">
                    {initials(bride.name)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[15px] font-semibold text-text-primary truncate">
                      {bride.name}
                    </div>
                    <div
                      className={`text-[13px] mt-0.5 truncate ${
                        bride.phone ? "text-text-secondary" : "text-text-tertiary"
                      }`}
                    >
                      {bride.phone || "—"}
                    </div>
                  </div>
                  <div className="text-text-tertiary text-base">›</div>
                </button>
              ))
            )}
          </>
        )}
      </div>
    </>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
