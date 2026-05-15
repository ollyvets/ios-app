import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { fashnRun } from "../_shared/fashn.ts";
import { createServiceClient, createUserClient } from "../_shared/supabase-client.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;
const FASHN_API_KEY = Deno.env.get("FASHN_API_KEY")!;
const SIGNED_URL_EXPIRY = 600; // 10 min
const FASHN_BATCH_SIZE = 5; // parallel FASHN /run calls per batch

// Provider switch — required, no default. A missing or typo'd env var
// throws at module load so the deploy fails loudly instead of silently
// routing traffic to a deprecated provider. To roll back from OpenAI to
// FASHN, explicitly set TRYON_PROVIDER=fashn on the project before
// redeploying — the FASHN code path stays maintained until the deprecation
// slice deletes it.
const TRYON_PROVIDER_RAW = Deno.env.get("TRYON_PROVIDER")?.toLowerCase();
if (TRYON_PROVIDER_RAW !== "openai" && TRYON_PROVIDER_RAW !== "fashn") {
  throw new Error(
    `TRYON_PROVIDER must be 'openai' or 'fashn' (got: ${TRYON_PROVIDER_RAW ?? "(unset)"})`
  );
}
const TRYON_PROVIDER: "openai" | "fashn" = TRYON_PROVIDER_RAW;
const TRYON_WORKER_SECRET = Deno.env.get("TRYON_WORKER_SECRET") ?? "";

interface RequestBody {
  salon_id: string | null;
  bride_id: string;
  bride_photo_path: string;
  dress_ids: string[];
  demo_pin: string | null;
}

export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  try {
    // 1. Parse body
    const body: RequestBody = await req.json();
    const { salon_id, bride_id, bride_photo_path, dress_ids, demo_pin } = body;

    if (!bride_id) {
      return json({ error: "Missing bride_id" }, 200, origin);
    }
    if (!bride_photo_path || !dress_ids?.length) {
      return json({ error: "Missing bride_photo_path or dress_ids" }, 200, origin);
    }
    if (dress_ids.length > 10) {
      return json({ error: "Max 10 dresses per fitting" }, 200, origin);
    }

    // 2. Auth + credit balance check (no consumption yet — deferred to step 4)
    const serviceClient = createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    let salonId: string;
    // Closure over the caller's consumption side-effect. Runs only after
    // bride validation passes, so invalid brides never burn a credit.
    let consumeCredits: () => Promise<void>;

    if (demo_pin) {
      const { data: pinRow, error: pinError } = await serviceClient
        .from("demo_pins")
        .select("id, credits_total, credits_used, expires_at, auth_user_id")
        .eq("pin_code", demo_pin)
        .single();

      if (pinError || !pinRow) {
        return json({ error: "Invalid demo PIN" }, 200, origin);
      }
      if (new Date(pinRow.expires_at) < new Date()) {
        return json({ error: "Demo PIN expired" }, 200, origin);
      }
      // validate-demo-pin lazy-creates the synthetic auth user on first PIN
      // validation (Slice 6 of brides). If a PIN row predates that flow or
      // the lazy-create step failed, we can't proceed — there's no
      // salon_profiles row to FK against, no bride keyed on this id.
      if (!pinRow.auth_user_id) {
        return json({ error: "Demo session not initialized" }, 200, origin);
      }
      const demoRemaining = pinRow.credits_total - pinRow.credits_used;
      if (demoRemaining < dress_ids.length) {
        return json({ error: "Demo credits exhausted" }, 200, origin);
      }

      // Use the synthetic auth user as the canonical demo tenant id. Brides
      // and dresses are seeded under auth_user_id by validate-demo-pin, and
      // salon_profiles has a matching row via the 006 trigger — so the
      // bride lookup, the credit consumption, and the fittings INSERT (FK
      // → salon_profiles(id)) all work consistently.
      salonId = pinRow.auth_user_id;
      consumeCredits = async () => {
        await serviceClient
          .from("demo_pins")
          .update({ credits_used: pinRow.credits_used + dress_ids.length })
          .eq("id", pinRow.id);
      };
    } else if (salon_id) {
      const authHeader = req.headers.get("Authorization");
      if (!authHeader?.startsWith("Bearer ")) {
        return json({ error: "Missing auth token" }, 200, origin);
      }
      const jwt = authHeader.slice(7);
      const userClient = createUserClient(SUPABASE_URL, SUPABASE_ANON_KEY, jwt);

      const {
        data: { user },
        error: userError,
      } = await userClient.auth.getUser();
      if (userError || !user || user.id !== salon_id) {
        return json({ error: "Unauthorized salon" }, 200, origin);
      }

      const { data: profile, error: profileError } = await serviceClient
        .from("salon_profiles")
        .select("tryons_limit, tryons_used, suspended_at")
        .eq("id", salon_id)
        .single();

      if (profileError || !profile) {
        return json({ error: "Salon profile not found" }, 200, origin);
      }

      // Defense-in-depth: client-side signIn already blocks suspended salons,
      // but a stolen JWT in the ~1h between suspend and expiry would still
      // reach here. Refuse explicitly.
      if (profile.suspended_at) {
        return json({ error: "Account suspended" }, 200, origin);
      }

      const remaining = profile.tryons_limit - profile.tryons_used;
      if (remaining < dress_ids.length) {
        return json({ error: "Insufficient try-ons" }, 200, origin);
      }

      salonId = salon_id;
      consumeCredits = async () => {
        await serviceClient
          .from("salon_profiles")
          .update({ tryons_used: profile.tryons_used + dress_ids.length })
          .eq("id", salon_id);
      };
    } else {
      return json({ error: "No salon_id or demo_pin" }, 200, origin);
    }

    // 3. Validate bride ownership (before credits are spent)
    // Demo flow currently can't satisfy this — demo gets its own bride in
    // Slice 6 of the Brides feature. Until then, demo try-ons fail here.
    const { data: bride, error: brideError } = await serviceClient
      .from("brides")
      .select("id, salon_id, deleted_at")
      .eq("id", bride_id)
      .eq("salon_id", salonId)
      .is("deleted_at", null)
      .maybeSingle();

    if (brideError || !bride) {
      return json({ error: "Invalid bride" }, 200, origin);
    }

    // 4. Consume credits — safe now that the fitting will actually be created
    await consumeCredits();

    // 5. Create fitting record
    const { data: fitting, error: fittingError } = await serviceClient
      .from("fittings")
      .insert({ salon_id: salonId, bride_id, bride_photo_path, status: "processing" })
      .select("id")
      .single();

    if (fittingError || !fitting) {
      return json({ error: "Failed to create fitting" }, 200, origin);
    }

    const fittingId = fitting.id;

    // 6. Create fitting_images records
    const imageRecords = dress_ids.map((dressId) => ({
      fitting_id: fittingId,
      dress_id: dressId,
      status: "processing" as const,
    }));

    const { data: images, error: imgError } = await serviceClient
      .from("fitting_images")
      .insert(imageRecords)
      .select("id, dress_id");

    if (imgError || !images) {
      return json({ error: "Failed to create fitting images" }, 200, origin);
    }

    // 7. Get signed URLs for dress images (private buckets)
    const { data: dressRows } = await serviceClient
      .from("dresses")
      .select("id, image_path")
      .in("id", dress_ids);

    const dressUrlMap = new Map<string, string>();
    for (const d of dressRows || []) {
      const { data: signedData } = await serviceClient.storage
        .from("dresses")
        .createSignedUrl(d.image_path, SIGNED_URL_EXPIRY);
      if (signedData?.signedUrl) dressUrlMap.set(d.id, signedData.signedUrl);
    }

    // Get signed URL for bride photo
    const { data: brideSignedData } = await serviceClient.storage
      .from("bride-photos")
      .createSignedUrl(bride_photo_path, SIGNED_URL_EXPIRY);
    const bridePhotoUrl = brideSignedData?.signedUrl;

    if (!bridePhotoUrl) {
      await serviceClient
        .from("fittings")
        .update({ status: "failed", error_message: "Failed to get bride photo URL" })
        .eq("id", fittingId);
      return json({ error: "Failed to get bride photo URL", fitting_id: fittingId }, 200, origin);
    }

    // 8. Resolve garment URLs; mark images with missing URLs as failed.
    const submittable: { fittingImageId: string; garmentUrl: string }[] = [];
    for (const img of images) {
      const garmentUrl = dressUrlMap.get(img.dress_id) || null;
      if (!garmentUrl) {
        await serviceClient
          .from("fitting_images")
          .update({ status: "failed", error_message: "Dress image not found in storage" })
          .eq("id", img.id);
      } else {
        submittable.push({ fittingImageId: img.id, garmentUrl });
      }
    }

    // If ALL images failed at URL stage, finalize fitting now and return.
    if (submittable.length === 0) {
      await serviceClient
        .from("fittings")
        .update({ status: "failed", error_message: "No valid dress images found" })
        .eq("id", fittingId);
      return json({ fitting_id: fittingId }, 200, origin);
    }

    // 9. Submit jobs to the configured try-on provider.
    if (TRYON_PROVIDER === "openai") {
      // Fan out to tryon-openai-worker per image. Each worker has the Pro-tier
      // EdgeRuntime.waitUntil budget (~400s) for one gpt-image-2 call (~30-60s),
      // optional retry (~60s with 500ms backoff), and possible FASHN fallback
      // (~120s incl. poll). The reconcile cron is still the safety net for
      // crashed / hung workers (10-min timeout).
      // poll-tryon already filters on fashn_job_id IS NOT NULL, so it leaves
      // OpenAI rows alone — the worker is the only writer for those.
      await Promise.all(
        submittable.map(async ({ fittingImageId }) => {
          try {
            // Fire-and-forget invoke. We don't await the worker's full body
            // because that's the whole point of fanning out — the request
            // returns instantly while the worker churns.
            await fetch(`${SUPABASE_URL}/functions/v1/tryon-openai-worker`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "x-worker-secret": TRYON_WORKER_SECRET,
                Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
              },
              body: JSON.stringify({ fitting_image_id: fittingImageId }),
            });
          } catch (err) {
            const errorMsg = err instanceof Error ? err.message : String(err);
            await serviceClient
              .from("fitting_images")
              .update({
                status: "failed",
                error_message: `worker dispatch failed: ${errorMsg}`,
                completed_at: new Date().toISOString(),
              })
              .eq("id", fittingImageId);
          }
        })
      );
    } else {
      // Submit FASHN jobs server-side in parallel batches. Per-image failure
      // flips that row to `failed` but does not fail the whole fitting.
      // Finalization (status transitions, credit refunds for failed rows)
      // happens in poll-tryon, which fitting-details polls on mount and the
      // reconcile cron invokes.
      for (let i = 0; i < submittable.length; i += FASHN_BATCH_SIZE) {
        const batch = submittable.slice(i, i + FASHN_BATCH_SIZE);
        await Promise.all(
          batch.map(async ({ fittingImageId, garmentUrl }) => {
            try {
              const { id: fashnJobId } = await fashnRun({
                garmentUrl,
                brideUrl: bridePhotoUrl,
                apiKey: FASHN_API_KEY,
              });
              await serviceClient
                .from("fitting_images")
                .update({ fashn_job_id: fashnJobId })
                .eq("id", fittingImageId);
            } catch (err) {
              const errorMsg = err instanceof Error ? err.message : String(err);
              await serviceClient
                .from("fitting_images")
                .update({
                  status: "failed",
                  error_message: errorMsg,
                  completed_at: new Date().toISOString(),
                })
                .eq("id", fittingImageId);
            }
          })
        );
      }
    }

    return json({ fitting_id: fittingId }, 200, origin);
  } catch (err) {
    console.error("generate-fitting error:", err);
    return json({ error: "Internal server error" }, 200, getAllowedOrigin(req));
  }
};

if (import.meta.main) Deno.serve(handler);

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}
