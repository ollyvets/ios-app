// tryon-openai-worker — handles ONE fitting_image at a time end-to-end:
//   1. Resolve the fitting_image, its fitting (bride_photo_path, salon_id),
//      and its dress.
//   2. Run the shared OpenAI pipeline (caption + edit).
//   3. Decode the base64 PNG and upload to the fitting-results bucket.
//   4. Update fitting_images: status='completed' + generated_image_path,
//      or status='failed' + error_message on any error.
//
// Concurrency: generate-fitting fans out to one worker invocation per
// fitting_image_id. The worker validates the request synchronously, then
// schedules the gpt-image-2 call in the background via EdgeRuntime.waitUntil
// and acknowledges the dispatch with a 200 immediately. This way generate-
// fitting's HTTP fan-out completes in ~100ms instead of blocking 30–60s on
// each worker — the user lands on /fittings/[id]/ promptly.
//
// poll-tryon never touches OpenAI rows (it filters on fashn_job_id IS NOT NULL),
// so the worker is the *only* writer for OpenAI-pipeline images. The reconcile
// cron's 10-minute timeout still applies — if the worker crashes or OpenAI
// hangs, the row gets failed + credit refunded by the cron, same as FASHN.
//
// Auth: this fn is meant to be invoked only by generate-fitting (service role).
// We don't gate on JWT; we gate on a shared secret (TRYON_WORKER_SECRET) so
// public callers can't trigger paid OpenAI calls. The secret is set as a
// Supabase function secret and provided as the x-worker-secret header by the
// caller.
//
// Deploy: supabase functions deploy tryon-openai-worker --no-verify-jwt
// (Gotcha #1 — ES256 JWTs aren't HS256-verifiable by the gateway.)
//
// Expected synchronous errors return HTTP 200 with { error } body — supabase-js
// hides non-2xx response bodies (same pattern as the rest of our edge fns).
// Errors that surface during background processing are written to
// fitting_images.error_message, not the HTTP response.

import { decodeBase64 } from "https://deno.land/std@0.224.0/encoding/base64.ts";
import { corsHeaders, getAllowedOrigin } from "../_shared/cors.ts";
import { createServiceClient } from "../_shared/supabase-client.ts";
import { runFashnTryon, runOpenAITryon } from "../_shared/tryon-pipeline.ts";

// EdgeRuntime is provided by Supabase's Deno edge runtime. Marked optional so
// `deno test` (which runs without the runtime) doesn't crash; the worker
// falls back to inline execution in that environment.
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SERVICE_ROLE_KEY")!;
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY") ?? "";
const FASHN_API_KEY = Deno.env.get("FASHN_API_KEY") ?? "";
const TRYON_WORKER_SECRET = Deno.env.get("TRYON_WORKER_SECRET") ?? "";

interface RequestBody {
  fitting_image_id?: unknown;
}

export const handler = async (req: Request): Promise<Response> => {
  const origin = getAllowedOrigin(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(origin) });
  }

  // Shared-secret gate — only generate-fitting (and admins debugging) should
  // call this fn since each call burns OpenAI credits.
  const provided = req.headers.get("x-worker-secret") || "";
  if (!TRYON_WORKER_SECRET || provided !== TRYON_WORKER_SECRET) {
    return json({ error: "Unauthorized" }, 401, origin);
  }

  let fittingImageId = "";
  try {
    const body = (await req.json()) as RequestBody;
    fittingImageId = typeof body.fitting_image_id === "string" ? body.fitting_image_id : "";
    if (!isUuid(fittingImageId)) {
      return json({ error: "fitting_image_id must be a uuid" }, 200, origin);
    }
  } catch (err) {
    return json({ error: `Bad request: ${errMsg(err)}` }, 200, origin);
  }

  // Schedule the heavy work in the background and acknowledge immediately.
  // EdgeRuntime.waitUntil keeps the function alive past `return` so the
  // OpenAI call + upload + DB write can finish; without it the runtime
  // would tear the in-flight promise down once the response is sent.
  const work = processFittingImage(fittingImageId);
  if (typeof EdgeRuntime !== "undefined" && EdgeRuntime?.waitUntil) {
    EdgeRuntime.waitUntil(work);
  } else {
    // Fallback for `deno test` — run inline.
    await work;
  }

  return json({ accepted: true, fitting_image_id: fittingImageId }, 200, origin);
};

if (import.meta.main) Deno.serve(handler);

async function processFittingImage(fittingImageId: string): Promise<void> {
  const serviceClient = createServiceClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    const { data: img } = await serviceClient
      .from("fitting_images")
      .select("id, fitting_id, dress_id, status")
      .eq("id", fittingImageId)
      .maybeSingle();
    if (!img) return; // Row vanished; nothing to do.

    // Idempotence: if a previous worker already finalized this row, bail
    // before burning another OpenAI call.
    if (img.status !== "processing") return;

    const { data: fitting } = await serviceClient
      .from("fittings")
      .select("id, salon_id, bride_photo_path")
      .eq("id", img.fitting_id)
      .maybeSingle();
    if (!fitting) {
      await markFailed(serviceClient, fittingImageId, "Parent fitting not found");
      return;
    }

    // Recover bride_photos.id from the path stored on fittings. Fittings
    // record the storage path (not the FK), but the pipeline caches captions
    // on bride_photos.id, so we resolve here.
    const { data: photo } = await serviceClient
      .from("bride_photos")
      .select("id")
      .eq("image_path", fitting.bride_photo_path)
      .is("deleted_at", null)
      .maybeSingle();
    if (!photo) {
      await markFailed(serviceClient, fittingImageId, "Bride photo not found for fitting");
      return;
    }

    const result = await runOpenAITryon(serviceClient, {
      bridePhotoId: photo.id,
      dressId: img.dress_id,
      apiKey: OPENAI_API_KEY,
    });

    // Fall back to FASHN when OpenAI's safety classifier blocks. FASHN
    // doesn't share OpenAI's classifier and reliably renders the sheer /
    // strapless dresses that gpt-image-2 hard-blocks (empirically verified
    // before this slice — see PR description). Only moderation_blocked
    // triggers fallback; 5xx / 429 / auth errors all surface as failures.
    let b64Png: string;
    let provider: "openai" | "fashn" = "openai";
    if (result.ok) {
      b64Png = result.data.b64Png;
    } else if (result.error.includes("moderation_blocked")) {
      const fashn = await runFashnTryon(serviceClient, {
        bridePhotoId: photo.id,
        dressId: img.dress_id,
        apiKey: FASHN_API_KEY,
      });
      if (!fashn.ok) {
        // Bubble both upstream errors so ops can see which provider failed how.
        await markFailed(
          serviceClient,
          fittingImageId,
          `${result.error}; FASHN fallback also failed: ${fashn.error}`
        );
        return;
      }
      b64Png = fashn.data.b64Png;
      provider = "fashn";
    } else {
      await markFailed(serviceClient, fittingImageId, result.error);
      return;
    }

    // Decode + upload to the fitting-results bucket. Path mirrors poll-tryon's
    // FASHN-side scheme so the rest of the app (signed-url fetch in fitting
    // details) doesn't need to care which provider produced the bytes.
    const pngBytes = decodeBase64(b64Png);
    const storagePath = `${fitting.salon_id}/${fitting.id}/${img.dress_id}-${crypto.randomUUID()}.png`;
    const { error: uploadErr } = await serviceClient.storage
      .from("fitting-results")
      .upload(storagePath, pngBytes, { contentType: "image/png" });
    if (uploadErr) {
      await markFailed(
        serviceClient,
        fittingImageId,
        `Storage upload failed: ${uploadErr.message}`
      );
      return;
    }

    const now = new Date().toISOString();
    await serviceClient
      .from("fitting_images")
      .update({
        status: "completed",
        generated_image_path: storagePath,
        completed_at: now,
        provider,
      })
      .eq("id", fittingImageId);
  } catch (err) {
    await markFailed(serviceClient, fittingImageId, errMsg(err)).catch(() => {});
  }
}

async function markFailed(
  client: ReturnType<typeof createServiceClient>,
  fittingImageId: string,
  message: string
): Promise<void> {
  await client
    .from("fitting_images")
    .update({
      status: "failed",
      error_message: message.slice(0, 500),
      completed_at: new Date().toISOString(),
    })
    .eq("id", fittingImageId);
}

function json(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), "Content-Type": "application/json" },
  });
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

// Exported for tests.
export function isUuid(s: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
}
