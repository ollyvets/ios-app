"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { formatDressDate } from "@/lib/format";
import { Plus } from "lucide-react";

type SalonRow = {
  id: string;
  salon_name: string;
  tryons_limit: number;
  tryons_used: number;
  suspended_at: string | null;
  created_at: string;
};

export default function AdminHomePage() {
  const router = useRouter();
  const [salons, setSalons] = useState<SalonRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("salon_profiles")
        .select("id, salon_name, tryons_limit, tryons_used, suspended_at, created_at")
        .order("created_at", { ascending: false });
      if (cancelled) return;
      if (error) {
        setError(error.message);
        return;
      }
      setSalons(data ?? []);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <TopBar
        title="Admin — Salons"
        action={
          <button
            onClick={() => router.push("/admin/new/")}
            data-testid="admin-new-salon-link"
            aria-label="Add salon"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full bg-accent text-white text-[13px] font-semibold cursor-pointer border-none active:scale-[0.98]"
          >
            <Plus size={14} /> Add salon
          </button>
        }
      />
      <div className="flex-1 overflow-y-auto scrollbar-hide p-4 pb-4">
        <button
          type="button"
          onClick={() => router.push("/admin/tryon-test/")}
          data-testid="admin-tryon-test-link"
          className="w-full mb-3 inline-flex items-center justify-between gap-2 h-10 px-3 rounded-[var(--radius-btn)] border border-border bg-surface text-[13px] font-medium text-text-primary cursor-pointer"
        >
          <span>Tryon test (gpt-image-2)</span>
          <span className="text-text-tertiary">Internal</span>
        </button>

        {error && (
          <div
            role="alert"
            className="bg-surface border border-danger/40 rounded-xl p-3.5 text-[13px] text-danger mb-3"
          >
            {error}
          </div>
        )}

        {salons === null && !error && (
          <div className="flex items-center justify-center py-10">
            <div className="w-6 h-6 border-[2.5px] border-accent border-r-accent/30 rounded-full animate-spin" />
          </div>
        )}

        {salons?.length === 0 && (
          <p className="text-[13px] text-text-secondary text-center mt-6">No salons yet.</p>
        )}

        {salons && salons.length > 0 && (
          <div data-testid="admin-salon-list" className="flex flex-col gap-2">
            {salons.map((s) => (
              <SalonRowCard key={s.id} salon={s} onClick={() => router.push(`/admin/${s.id}/`)} />
            ))}
          </div>
        )}
      </div>
    </>
  );
}

function SalonRowCard({ salon, onClick }: { salon: SalonRow; onClick: () => void }) {
  const remaining = salon.tryons_limit - salon.tryons_used;
  const pct = salon.tryons_limit > 0 ? (salon.tryons_used / salon.tryons_limit) * 100 : 0;
  const low = remaining <= Math.max(5, salon.tryons_limit * 0.1);
  const suspended = !!salon.suspended_at;
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={`admin-salon-${salon.id}`}
      className={`w-full text-left bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-4 cursor-pointer border-none active:scale-[0.99] transition-transform ${suspended ? "opacity-60" : ""}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-[15px] font-semibold text-text-primary truncate flex items-center gap-2">
          {salon.salon_name}
          {suspended && (
            <span className="text-[10px] font-bold uppercase tracking-wide text-danger bg-danger/10 rounded px-1.5 py-0.5">
              Suspended
            </span>
          )}
        </span>
        <span className="text-[11px] text-text-tertiary shrink-0">
          {formatDressDate(salon.created_at)}
        </span>
      </div>
      <div className="mt-2 text-[12px] text-text-secondary">
        {salon.tryons_used} / {salon.tryons_limit} used ·{" "}
        <span className={low ? "text-danger font-semibold" : ""}>{remaining} left</span>
      </div>
      <div className="mt-2 h-1.5 w-full rounded-full bg-border overflow-hidden">
        <div
          className={`h-full ${low ? "bg-danger" : "bg-accent"}`}
          style={{ width: `${Math.min(pct, 100)}%` }}
        />
      </div>
    </button>
  );
}
