// Orchestration layer for the gpt-image-2 try-on pipeline. Shared between
// the admin debug fn (tryon-openai-test) and the production worker
// (tryon-openai-worker) so both go through the exact same captioning,
// caching, prompt-composition, and edit-call path.
//
// The lower-level wrappers in _shared/openai.ts know nothing about the
// database; this module is what knows about caching captions on
// bride_photos and dresses rows, signing storage URLs, and resolving
// inputs by ID.

import {
  type BrideCaption,
  captionBride,
  captionDress,
  composeTryonPrompt,
  type DressCaption,
  editTryonImage,
} from "./openai.ts";

const SIGNED_URL_EXPIRY = 600; // 10 min

export type RunOpenAITryonResult = {
  prompt: string;
  b64Png: string;
  captions: { bride: BrideCaption; dress: DressCaption };
};

export type RunOpenAITryonInput = {
  bridePhotoId: string;
  dressId: string;
  apiKey: string;
};

// Returns null with an inline error message instead of throwing — both callers
// turn this into a `{ error }` envelope, and a thrown exception in the worker
// would mask which step failed.
export type RunOpenAITryonOutput =
  | { ok: true; data: RunOpenAITryonResult }
  | { ok: false; error: string };

// deno-lint-ignore no-explicit-any
type Client = any;

export async function runOpenAITryon(
  client: Client,
  input: RunOpenAITryonInput
): Promise<RunOpenAITryonOutput> {
  if (!input.apiKey) return { ok: false, error: "OPENAI_API_KEY is not configured" };

  const { data: photo } = await client
    .from("bride_photos")
    .select("id, image_path, gpt_caption")
    .eq("id", input.bridePhotoId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!photo) return { ok: false, error: "Bride photo not found" };

  const { data: dress } = await client
    .from("dresses")
    .select("id, image_path, gpt_caption")
    .eq("id", input.dressId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!dress) return { ok: false, error: "Dress not found" };

  const [brideUrl, dressUrl] = await Promise.all([
    signedUrl(client, "bride-photos", photo.image_path),
    signedUrl(client, "dresses", dress.image_path),
  ]);
  if (!brideUrl || !dressUrl) return { ok: false, error: "Failed to sign storage URLs" };

  // Caption with lazy cache. Mock branch in _shared/openai.ts short-circuits
  // both calls without hitting the network.
  let brideCaption: BrideCaption;
  let dressCaption: DressCaption;
  try {
    [brideCaption, dressCaption] = await Promise.all([
      resolveBrideCaption(client, photo.id, photo.gpt_caption, brideUrl, input.apiKey),
      resolveDressCaption(client, dress.id, dress.gpt_caption, dressUrl, input.apiKey),
    ]);
  } catch (err) {
    return { ok: false, error: `Caption step failed: ${errMsg(err)}` };
  }

  const prompt = composeTryonPrompt(brideCaption, dressCaption);

  try {
    const result = await editTryonImage({ brideUrl, dressUrl, prompt, apiKey: input.apiKey });
    return {
      ok: true,
      data: {
        prompt: result.prompt,
        b64Png: result.b64Png,
        captions: { bride: brideCaption, dress: dressCaption },
      },
    };
  } catch (err) {
    return { ok: false, error: `gpt-image-2 edit failed: ${errMsg(err)}` };
  }
}

async function resolveBrideCaption(
  client: Client,
  bridePhotoId: string,
  cached: unknown,
  brideUrl: string,
  apiKey: string
): Promise<BrideCaption> {
  if (cached && typeof cached === "object") return cached as BrideCaption;
  const c = await captionBride(brideUrl, apiKey);
  await client.from("bride_photos").update({ gpt_caption: c }).eq("id", bridePhotoId);
  return c;
}

async function resolveDressCaption(
  client: Client,
  dressId: string,
  cached: unknown,
  dressUrl: string,
  apiKey: string
): Promise<DressCaption> {
  if (cached && typeof cached === "object") return cached as DressCaption;
  const c = await captionDress(dressUrl, apiKey);
  await client.from("dresses").update({ gpt_caption: c }).eq("id", dressId);
  return c;
}

async function signedUrl(client: Client, bucket: string, path: string): Promise<string | null> {
  const { data } = await client.storage.from(bucket).createSignedUrl(path, SIGNED_URL_EXPIRY);
  return data?.signedUrl ?? null;
}

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
