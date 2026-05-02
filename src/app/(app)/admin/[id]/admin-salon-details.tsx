"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { formatDressDate } from "@/lib/format";
import { Plus } from "lucide-react";

const TOPUP_DELTA = 50;

type SalonDetail = {
  id: string;
  salon_name: string;
  tryons_limit: number;
  tryons_used: number;
  created_at: string;
};

function useSalonId(): string {
  // Static export: useParams returns "_". Read the real id from the URL.
  const [id, setId] = useState("");
  useEffect(() => {
    const match = window.location.pathname.match(/\/admin\/([^/]+)/);
    if (match) setId(match[1]);
  }, []);
  return id;
}

export default function AdminSalonDetails() {
  const router = useRouter();
  const salonId = useSalonId();

  const [salon, setSalon] = useState<SalonDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!salonId) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("salon_profiles")
        .select("id, salon_name, tryons_limit, tryons_used, created_at")
        .eq("id", salonId)
        .maybeSingle();
      if (cancelled) return;
      if (error || !data) {
        setNotFound(true);
        setLoading(false);
        return;
      }
      setSalon(data);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [salonId]);

  async function handleTopUp() {
    if (!salon || busy) return;
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("admin-update-salon", {
      body: { salon_id: salon.id, delta: TOPUP_DELTA },
    });
    setBusy(false);

    if (error || data?.error) {
      toast.error(data?.error ?? error?.message ?? "Top-up failed");
      return;
    }
    if (data?.salon) {
      setSalon({ ...salon, ...data.salon });
      toast.success(`+${TOPUP_DELTA} credits added`);
      if (data.audit_warning) {
        console.warn("audit insert failed:", data.audit_warning);
      }
    }
  }

  if (loading) {
    return (
      <>
        <TopBar title="Salon" backLabel="Admin" onBack={() => router.push("/admin/")} />
        <div className="flex-1 flex items-center justify-center">
          <div className="w-8 h-8 border-[3px] border-accent border-r-accent/30 rounded-full animate-spin" />
        </div>
      </>
    );
  }

  if (notFound || !salon) {
    return (
      <>
        <TopBar title="Salon" backLabel="Admin" onBack={() => router.push("/admin/")} />
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-2">
          <p className="text-[15px] font-semibold text-text-primary">Salon not found</p>
          <p className="text-[13px] text-text-secondary">
            It may have been deleted, or the ID is wrong.
          </p>
        </div>
      </>
    );
  }

  const remaining = salon.tryons_limit - salon.tryons_used;
  const pct = salon.tryons_limit > 0 ? (salon.tryons_used / salon.tryons_limit) * 100 : 0;
  const low = remaining <= Math.max(5, salon.tryons_limit * 0.1);

  return (
    <>
      <TopBar title="Salon" backLabel="Admin" onBack={() => router.push("/admin/")} />
      <div className="flex-1 overflow-y-auto scrollbar-hide p-4 pb-4">
        <div
          data-testid="admin-salon-detail"
          className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-4"
        >
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-[18px] font-bold text-text-primary truncate">
              {salon.salon_name}
            </span>
            <span className="text-[11px] text-text-tertiary shrink-0">
              Added {formatDressDate(salon.created_at)}
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline justify-between">
              <span className="text-xs font-bold text-text-tertiary uppercase tracking-wide">
                Credits
              </span>
              <span
                data-testid="admin-salon-credits"
                className={`text-[13px] font-semibold ${low ? "text-danger" : "text-text-primary"}`}
              >
                {salon.tryons_used} / {salon.tryons_limit} used · {remaining} left
              </span>
            </div>
            <div className="mt-2 h-2 w-full rounded-full bg-border overflow-hidden">
              <div
                className={`h-full ${low ? "bg-danger" : "bg-accent"}`}
                style={{ width: `${Math.min(pct, 100)}%` }}
              />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={handleTopUp}
          disabled={busy}
          data-testid="admin-topup-button"
          className="mt-4 w-full h-[52px] rounded-[var(--radius-btn)] bg-accent text-white text-base font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed active:scale-[0.98] border-none"
        >
          {busy ? (
            <span className="w-5 h-5 border-[2.5px] border-white border-r-white/40 rounded-full animate-spin" />
          ) : (
            <Plus size={16} />
          )}
          +{TOPUP_DELTA} credits
        </button>
        <p className="text-[11px] text-text-tertiary text-center mt-2">
          Tap multiple times for larger top-ups.
        </p>
      </div>
    </>
  );
}
