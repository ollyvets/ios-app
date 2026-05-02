"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabase } from "@/lib/supabase";
import { useAuth } from "@/lib/auth-context";
import { TopBar } from "@/components/ui/top-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { formatDressDate } from "@/lib/format";
import { Plus, Pause, Play } from "lucide-react";

const TOPUP_DELTA = 50;

type SalonDetail = {
  id: string;
  salon_name: string;
  tryons_limit: number;
  tryons_used: number;
  suspended_at: string | null;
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
  const { user } = useAuth();
  const salonId = useSalonId();

  const [salon, setSalon] = useState<SalonDetail | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [suspendBusy, setSuspendBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => {
    if (!salonId) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("salon_profiles")
        .select("id, salon_name, tryons_limit, tryons_used, suspended_at, created_at")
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

  async function handleToggleSuspend() {
    if (!salon || suspendBusy) return;
    const nextSuspended = !salon.suspended_at;
    setSuspendBusy(true);
    setConfirmOpen(false);
    const { data, error } = await supabase.functions.invoke("admin-suspend-salon", {
      body: { salon_id: salon.id, suspended: nextSuspended },
    });
    setSuspendBusy(false);

    if (error || data?.error) {
      toast.error(data?.error ?? error?.message ?? "Suspend failed");
      return;
    }
    if (data?.salon) {
      setSalon({ ...salon, ...data.salon });
      toast.success(nextSuspended ? "Salon suspended" : "Salon reactivated");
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
  const suspended = !!salon.suspended_at;
  const isSelf = user?.id === salon.id;

  return (
    <>
      <TopBar title="Salon" backLabel="Admin" onBack={() => router.push("/admin/")} />
      <div className="flex-1 overflow-y-auto scrollbar-hide p-4 pb-4">
        {suspended && (
          <div
            data-testid="admin-salon-suspended-banner"
            role="alert"
            className="mb-3 bg-surface border border-danger/40 rounded-xl p-3.5 text-[13px] text-danger"
          >
            Suspended {salon.suspended_at ? formatDressDate(salon.suspended_at) : ""} — sign-in is
            blocked. Unsuspend to restore access.
          </div>
        )}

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
          disabled={busy || suspended}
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

        <button
          type="button"
          onClick={() => (suspended ? handleToggleSuspend() : setConfirmOpen(true))}
          disabled={suspendBusy || isSelf}
          data-testid="admin-suspend-button"
          className={`mt-6 w-full h-12 rounded-[var(--radius-btn)] border-[1.5px] text-[15px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed active:scale-[0.98] bg-transparent ${
            suspended ? "border-accent text-accent" : "border-danger/50 text-danger"
          }`}
        >
          {suspendBusy ? (
            <span className="w-4 h-4 border-[2px] border-current border-r-current/30 rounded-full animate-spin" />
          ) : suspended ? (
            <Play size={15} />
          ) : (
            <Pause size={15} />
          )}
          {suspended ? "Unsuspend salon" : "Suspend salon"}
        </button>
        {isSelf && (
          <p className="text-[11px] text-text-tertiary text-center mt-2">
            You can&apos;t suspend your own salon.
          </p>
        )}
      </div>

      <Modal
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Suspend salon?"
        actions={
          <>
            <Button variant="ghost" onClick={() => setConfirmOpen(false)} disabled={suspendBusy}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleToggleSuspend} loading={suspendBusy}>
              Suspend
            </Button>
          </>
        }
      >
        <p>
          This blocks <strong>{salon.salon_name}</strong> from signing in. No data is deleted — you
          can unsuspend any time to restore access.
        </p>
      </Modal>
    </>
  );
}
