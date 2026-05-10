// Server-side safety net: invoked every 20s by pg_cron + pg_net.
//
// Responsibility:
// 1. Drive any in-progress fitting forward even when no browser is open, by
//    invoking poll-tryon per fitting. poll-tryon handles FASHN status checks,
//    result downloads, CAS finalization, and per-image credit refunds.
// 2. Time out stale fittings (older than FITTING_TIMEOUT_MINUTES) — mark them
//    failed and refund any unspent credits.
//
// Demo vs. real fittings: fittings.salon_id stores either a salon_profiles.id
// OR a demo_pins.id depending on the caller. We disambiguate by looking up
// demo_pins first; if a row exists with id = salon_id, this is a demo
// fitting and poll-tryon needs the pin_code (not the id) for refunds.
//
// Auth: gated behind a shared secret (RECONCILE_CRON_SECRET) so only the
// scheduled pg_cron job can invoke it. `--no-verify-jwt` is set at deploy so
// the usual Supabase JWT gate doesn't apply.

import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { createServiceClient } from "../_shared/supabase-client.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;
const RECONCILE_CRON_SECRET = Deno.env.get("RECONCILE_CRON_SECRET") || "";
// Forwarded as x-internal-secret to poll-tryon — this fn is the only
// service-side caller of poll-tryon; browsers go through the user-JWT path.
const POLL_TRYON_SECRET = Deno.env.get("POLL_TRYON_SECRET") ?? "";

const FITTING_TIMEOUT_MINUTES = 10;
const POLL_INVOKE_CONCURRENCY = 5;

type FittingRow = {
  id: string;
  salon_id: string;
  created_at: string;
};

export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  // Shared-secret gate: rejects any caller that isn't our pg_cron job.
  const providedSecret = req.headers.get("x-reconcile-secret") || "";
  if (!RECONCILE_CRON_SECRET || providedSecret !== RECONCILE_CRON_SECRET) {
    return json({ error: "Unauthorized" }, 401, origin);
  }

  try {
    const serviceClient = createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const cutoff = new Date(Date.now() - FITTING_TIMEOUT_MINUTES * 60_000).toISOString();

    // 1. Time-out stale processing fittings.
    const { data: stale } = await serviceClient
      .from("fittings")
      .select("id, salon_id, created_at")
      .eq("status", "processing")
      .lt("created_at", cutoff);

    let timedOutCount = 0;
    for (const f of (stale || []) as FittingRow[]) {
      const finalized = await timeoutFitting(serviceClient, f);
      if (finalized) timedOutCount++;
    }

    // 2. Drive still-processing fittings forward via poll-tryon.
    const { data: active } = await serviceClient
      .from("fittings")
      .select("id, salon_id")
      .eq("status", "processing")
      .gte("created_at", cutoff);

    const targets = (active || []) as Array<Pick<FittingRow, "id" | "salon_id">>;

    // Parallelize but cap concurrency so a large backlog can't nuke FASHN
    // rate limits or the edge function's outbound socket budget.
    let polledCount = 0;
    for (let i = 0; i < targets.length; i += POLL_INVOKE_CONCURRENCY) {
      const batch = targets.slice(i, i + POLL_INVOKE_CONCURRENCY);
      await Promise.allSettled(
        batch.map(async (row) => {
          const demoPin = await resolveDemoPinCode(serviceClient, row.salon_id);
          await serviceClient.functions.invoke("poll-tryon", {
            body: { fitting_id: row.id, salon_id: row.salon_id, demo_pin: demoPin },
            headers: { "x-internal-secret": POLL_TRYON_SECRET },
          });
          polledCount++;
        })
      );
    }

    return json({ timed_out: timedOutCount, polled: polledCount }, 200, origin);
  } catch (err) {
    console.error("cron-reconcile-fittings error:", err);
    return json({ error: "Internal server error" }, 200, origin);
  }
};

// Demo fittings store fittings.salon_id = demo_pins.id. Try that lookup; if
// it hits, this is a demo fitting and we return the pin_code for poll-tryon's
// refund path. Otherwise null (real salon).
async function resolveDemoPinCode(
  client: ReturnType<typeof createServiceClient>,
  salonOrPinId: string
): Promise<string | null> {
  const { data } = await client
    .from("demo_pins")
    .select("pin_code")
    .eq("id", salonOrPinId)
    .maybeSingle();
  return data?.pin_code ?? null;
}

// Mark a stale fitting as failed + refund any credits for still-pending images.
// Uses CAS so a late-arriving poll-tryon call can't double-finalize. Returns
// true if this call was the one that flipped the status.
async function timeoutFitting(
  client: ReturnType<typeof createServiceClient>,
  f: FittingRow
): Promise<boolean> {
  const { data: updated } = await client
    .from("fittings")
    .update({
      status: "failed",
      error_message: `Timed out after ${FITTING_TIMEOUT_MINUTES} minutes`,
    })
    .eq("id", f.id)
    .eq("status", "processing")
    .select("id");

  if (!updated || updated.length === 0) return false;

  // Count images still pending — those never completed and should be refunded.
  const { data: imgs } = await client
    .from("fitting_images")
    .select("id, status")
    .eq("fitting_id", f.id);

  const stillPending = (imgs || []).filter((i) => i.status === "processing");
  if (stillPending.length === 0) return true;

  // Flip pending → failed so the fitting-detail page renders a clear state.
  const nowIso = new Date().toISOString();
  await client
    .from("fitting_images")
    .update({ status: "failed", error_message: "Timed out", completed_at: nowIso })
    .in(
      "id",
      stillPending.map((i) => i.id)
    );

  // Refund credits: same math as poll-tryon's finalize branch.
  const { data: demoRow } = await client
    .from("demo_pins")
    .select("id, credits_used")
    .eq("id", f.salon_id)
    .maybeSingle();

  if (demoRow) {
    await client
      .from("demo_pins")
      .update({ credits_used: Math.max(0, demoRow.credits_used - stillPending.length) })
      .eq("id", demoRow.id);
  } else {
    const { data: profile } = await client
      .from("salon_profiles")
      .select("tryons_used")
      .eq("id", f.salon_id)
      .single();
    if (profile) {
      await client
        .from("salon_profiles")
        .update({ tryons_used: Math.max(0, profile.tryons_used - stillPending.length) })
        .eq("id", f.salon_id);
    }
  }

  return true;
}

if (import.meta.main) Deno.serve(handler);

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}
