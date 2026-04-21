"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { supabase } from "./supabase";
import { useAuth } from "./auth-context";
import { decideFittingToast } from "./fitting-toast";
import type { Fitting } from "./types/database";

// Subscribes to postgres_changes on `fittings` filtered by salon_id.
// When a fitting we were tracking as `processing` flips to a terminal
// status, fire a toast with a View action. This is the app-wide signal
// for users who closed the /fittings/[id] tab mid-generation — the
// reconcile cron finalizes the row, Realtime pushes the update, we
// notify. Requires Realtime replication enabled on the `fittings` table.
export function FittingsWatcher() {
  const { profile } = useAuth();
  const router = useRouter();
  const activeIds = useRef<Set<string>>(new Set());

  useEffect(() => {
    const salonId = profile?.id;
    if (!salonId) return;

    let cancelled = false;

    (async () => {
      const { data } = await supabase
        .from("fittings")
        .select("id")
        .eq("salon_id", salonId)
        .eq("status", "processing")
        .is("deleted_at", null);
      if (cancelled) return;
      for (const row of data || []) activeIds.current.add(row.id);
    })();

    const channel = supabase
      .channel(`fittings:${salonId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "fittings",
          filter: `salon_id=eq.${salonId}`,
        },
        (payload) => {
          const row = payload.new as Fitting;
          if (row.status === "processing") activeIds.current.add(row.id);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "fittings",
          filter: `salon_id=eq.${salonId}`,
        },
        (payload) => {
          const newRow = payload.new as Fitting;
          const wasActive = activeIds.current.has(newRow.id);

          if (newRow.status === "processing") {
            activeIds.current.add(newRow.id);
            return;
          }

          if (!wasActive) return;
          activeIds.current.delete(newRow.id);

          const onFittingPage =
            typeof window !== "undefined" &&
            window.location.pathname.includes(`/fittings/${newRow.id}`);

          const decision = decideFittingToast({
            newStatus: newRow.status,
            wasActive: true,
            deleted: !!newRow.deleted_at,
            onFittingPage,
          });

          if (decision.kind === "none") return;

          const view = () => router.push(`/fittings/${newRow.id}/`);
          toast[decision.kind](decision.message, {
            action: { label: "View", onClick: view },
            duration: 8000,
          });
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [profile?.id, router]);

  return null;
}
