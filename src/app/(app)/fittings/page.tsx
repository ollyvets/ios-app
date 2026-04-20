"use client";

import { useState, useEffect, useCallback } from "react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { supabase } from "@/lib/supabase";
import { TopBar } from "@/components/ui/top-bar";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import type { Fitting } from "@/lib/types/database";
import { formatFittingDate } from "@/lib/format";
import { fittingListSubtitle } from "@/lib/status-badge";

interface FittingWithCount extends Fitting {
  image_count: number;
}

export default function FittingsPage() {
  const router = useRouter();
  const { user } = useAuth();
  const [fittings, setFittings] = useState<FittingWithCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<FittingWithCount | null>(null);

  const salonId = user?.id;

  const fetchFittings = useCallback(async () => {
    if (!salonId) return;

    const { data } = await supabase
      .from("fittings")
      .select("*, fitting_images(count)")
      .eq("salon_id", salonId)
      .is("deleted_at", null)
      .neq("status", "deleted")
      .order("created_at", { ascending: false });

    const mapped = (data || []).map((f: Record<string, unknown>) => ({
      ...f,
      image_count: (f.fitting_images as { count: number }[])?.[0]?.count || 0,
    }));

    setFittings(mapped as FittingWithCount[]);
    setLoading(false);
  }, [salonId]);

  useEffect(() => {
    fetchFittings();
  }, [fetchFittings]);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    await supabase
      .from("fittings")
      .update({ deleted_at: new Date().toISOString(), status: "deleted" })
      .eq("id", deleteTarget.id);
    setDeleteTarget(null);
    fetchFittings();
    toast.success("Fitting deleted");
  };

  return (
    <>
      <TopBar title="Fittings" />

      <div className="flex-1 overflow-y-auto scrollbar-hide p-4">
        {loading ? (
          <>
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="animate-shimmer rounded-[var(--radius-card)] h-[84px] mb-2.5"
              />
            ))}
          </>
        ) : fittings.length === 0 ? (
          <div className="flex flex-col items-center justify-center pt-16 text-center gap-3">
            <div className="text-6xl text-text-tertiary">✨</div>
            <p className="text-base font-semibold text-text-primary">No fittings yet</p>
            <p className="text-sm text-text-secondary max-w-[260px] leading-relaxed mb-2">
              Pick a bride and generate try-on looks. Results will show up here.
            </p>
            <button
              onClick={() => router.push("/brides/")}
              aria-label="Start a fitting"
              data-testid="fittings-empty-cta"
              className="h-12 px-6 rounded-[var(--radius-btn)] bg-accent text-white text-[15px] font-semibold cursor-pointer shadow-[0_6px_18px_rgba(201,132,127,0.35)] border-none"
            >
              Start a fitting
            </button>
          </div>
        ) : (
          fittings.map((fitting) => (
            <div
              key={fitting.id}
              className="bg-surface rounded-[var(--radius-card)] shadow-[var(--shadow-card)] p-3.5 pl-4 mb-2.5 flex items-center gap-3.5 cursor-pointer transition-transform active:scale-[0.98]"
              onClick={() => {
                // Defensive: clear any stale bride-origin hint from a prior
                // navigation that never reached fitting-details.
                sessionStorage.removeItem("fitting_origin");
                router.push(`/fittings/${fitting.id}/`);
              }}
            >
              <div className="w-14 h-14 rounded-full bg-gradient-to-br from-accent-light to-[#dcc5c3] flex items-center justify-center text-[26px] shrink-0">
                👰
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-text-primary">
                  {formatFittingDate(fitting.created_at)}
                </p>
                <p className="text-[13px] text-text-secondary mt-0.5">
                  {fittingListSubtitle(fitting.status, fitting.image_count)}
                </p>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setDeleteTarget(fitting);
                }}
                className="w-9 h-9 flex items-center justify-center rounded-lg bg-transparent border-none cursor-pointer transition-colors active:bg-bg"
              >
                <Trash2 size={18} className="text-text-tertiary" />
              </button>
            </div>
          ))
        )}
      </div>

      <Modal
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        title="Delete Fitting"
        actions={
          <>
            <Button variant="ghost" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleDelete}>
              Delete
            </Button>
          </>
        }
      >
        Are you sure you want to delete this fitting?
      </Modal>
    </>
  );
}
