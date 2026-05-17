// OpenAI wrapper for the gpt-image-2 try-on pipeline. Mirrors the FASHN
// wrapper's shape (mock branch + small surface area) so swapping providers
// stays mechanical.
//
// Three exported functions:
//   1. captionBride / captionDress — gpt-4o-mini structured-output vision
//      pass that turns each reference photo into a fixed-shape JSON blob.
//      Cached on the dresses / brides row by callers.
//   2. composeTryonPrompt — pure function that slots both captions into the
//      structural prompt scaffolding. Exported standalone so tests can pin
//      it without hitting the network.
//   3. editTryonImage — calls /v1/images/edits with model=gpt-image-2,
//      quality=medium, size=1024x1024, two reference images + the composed
//      prompt. Returns base64 PNG bytes.
//
// OPENAI_MOCK=1 short-circuits all three so staging + CI never burn tokens.
// Bride caption returns a fixed sample blob, dress caption likewise; the
// edit call returns a tiny synthesized PNG so downstream code (uploaders,
// pollers, frontend renders) sees plausible bytes.
//
// The synchronous shape of editTryonImage is deliberate — gpt-image-2 has no
// async/webhook mode. Callers must run inside a worker that can wait 30–60s
// per call without holding a user request open.

import { encodeBase64 } from "https://deno.land/std@0.224.0/encoding/base64.ts";

export const OPENAI_MOCK = Deno.env.get("OPENAI_MOCK") === "1";

const OPENAI_BASE = "https://api.openai.com/v1";
const CAPTION_MODEL = "gpt-4o-mini";
const EDIT_MODEL = "gpt-image-2";
const EDIT_QUALITY = "medium";
const EDIT_SIZE = "1024x1024";

export type BrideCaption = {
  pose: string;
  hair: string;
  current_outfit: string;
  background: string;
  lighting: string;
  framing: string;
};

export type DressCaption = {
  silhouette: string;
  neckline: string;
  sleeves: string;
  bodice_details: string;
  skirt_details: string;
  train: string;
  palette: string;
};

const BRIDE_CAPTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["pose", "hair", "current_outfit", "background", "lighting", "framing"],
  properties: {
    pose: {
      type: "string",
      description:
        "Body posture, stance, where the arms and feet are. Concise — one short sentence.",
    },
    hair: {
      type: "string",
      description: "Hair color, length, style, parting. Concise — one short sentence.",
    },
    current_outfit: {
      type: "string",
      description:
        "What the subject is currently wearing — clothing items, footwear. This will be replaced. Concise.",
    },
    background: {
      type: "string",
      description:
        "What is behind and around the subject — backdrop type, color, any visible texture. Concise.",
    },
    lighting: {
      type: "string",
      description:
        "Direction, color temperature, hardness/softness of the key light, and any visible shadows. Concise.",
    },
    framing: {
      type: "string",
      description:
        "Camera distance (full-body, knees-up, etc), angle, where the subject is in frame. Concise.",
    },
  },
} as const;

const DRESS_CAPTION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "silhouette",
    "neckline",
    "sleeves",
    "bodice_details",
    "skirt_details",
    "train",
    "palette",
  ],
  properties: {
    silhouette: {
      type: "string",
      description:
        "Overall gown shape — A-line, mermaid, ball gown, sheath, etc — and how fitted it is.",
    },
    neckline: {
      type: "string",
      description:
        "Neckline shape only — sweetheart, V-neck, square, halter, illusion, etc. Don't describe sleeves here.",
    },
    sleeves: {
      type: "string",
      description:
        "Sleeves and shoulder coverage — strapless, spaghetti straps, off-shoulder, cap sleeves, " +
        "short sleeves, three-quarter sleeves, long sleeves, illusion long sleeves with lace, " +
        "bishop sleeves, puff sleeves, detachable sleeves, etc. Include fabric (lace, tulle, satin) " +
        "and any sleeve ornamentation. If the gown is strapless or sleeveless, say so explicitly.",
    },
    bodice_details: {
      type: "string",
      description:
        "Bodice ornamentation: lace, embroidery, beading, applique, structure. If plain, say plain.",
    },
    skirt_details: {
      type: "string",
      description: "Skirt fabric, layering, ornamentation, fullness.",
    },
    train: { type: "string", description: "Train length / type, or 'none'." },
    palette: {
      type: "string",
      description: "Dominant colors — ivory, champagne, blush, pure white, etc.",
    },
  },
} as const;

const BRIDE_INSTRUCTION =
  "Describe ONLY what is visible in this photo of a person. Do not invent details. " +
  "These fields will be used as preservation hints for a try-on pipeline that must keep the " +
  "subject identical — so be specific about hair, pose, lighting, and background.";

const DRESS_INSTRUCTION =
  "Describe ONLY what is visible in this photo of a wedding gown. Do not invent details. " +
  "These fields will be used to instruct an image editor to reproduce this exact gown on a " +
  "different person, so describe the silhouette and ornamentation precisely. " +
  "Pay special attention to sleeves and shoulder coverage — many gowns have distinctive " +
  "sleeves (long lace, off-shoulder, cap, bishop, illusion) that the image editor will miss " +
  "if you don't call them out explicitly. If sleeveless or strapless, state that.";

const MOCK_BRIDE_CAPTION: BrideCaption = {
  pose: "standing, feet slightly apart, arms relaxed at sides",
  hair: "shoulder-length straight hair, parted center",
  current_outfit: "casual everyday clothing",
  background: "neutral studio backdrop",
  lighting: "soft front-key studio lighting, gentle falloff",
  framing: "full-body, front-on, subject centered",
};

const MOCK_DRESS_CAPTION: DressCaption = {
  silhouette: "A-line gown with fitted bodice",
  neckline: "sweetheart neckline",
  sleeves: "off-shoulder lace cap sleeves",
  bodice_details: "lace appliqué over illusion mesh",
  skirt_details: "flowing tulle skirt with subtle floral detail",
  train: "modest chapel train",
  palette: "ivory and champagne",
};

export async function captionBride(brideUrl: string, apiKey: string): Promise<BrideCaption> {
  if (OPENAI_MOCK) return MOCK_BRIDE_CAPTION;
  return (await callCaptionApi(
    brideUrl,
    apiKey,
    BRIDE_INSTRUCTION,
    "bride_caption",
    BRIDE_CAPTION_SCHEMA
  )) as BrideCaption;
}

export async function captionDress(dressUrl: string, apiKey: string): Promise<DressCaption> {
  if (OPENAI_MOCK) return MOCK_DRESS_CAPTION;
  return (await callCaptionApi(
    dressUrl,
    apiKey,
    DRESS_INSTRUCTION,
    "dress_caption",
    DRESS_CAPTION_SCHEMA
  )) as DressCaption;
}

// Internal — drives the chat-completions structured-output call. Both caption
// types share this shape; only the schema and instruction differ.
async function callCaptionApi(
  imageUrl: string,
  apiKey: string,
  instruction: string,
  schemaName: string,
  // deno-lint-ignore no-explicit-any
  schema: any
): Promise<unknown> {
  const resp = await fetch(`${OPENAI_BASE}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: CAPTION_MODEL,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: instruction },
            { type: "image_url", image_url: { url: imageUrl } },
          ],
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: schemaName, schema, strict: true },
      },
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`OpenAI caption error ${resp.status}: ${errText}`);
  }
  const data = await resp.json();
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== "string") {
    throw new Error("OpenAI caption returned no content");
  }
  return JSON.parse(content);
}

export function composeTryonPrompt(bride: BrideCaption, dress: DressCaption): string {
  return `Virtual wedding-dress try-on. Two reference images are provided:
  REFERENCE A: a bridal gown reference (the target outfit).
  REFERENCE B: the subject — ${bride.current_outfit}.
Task: produce a single photorealistic full-body editorial portrait of
the EXACT woman from REFERENCE B wearing the EXACT wedding gown from
REFERENCE A, composited into her original studio scene.
STRICTLY preserve from REFERENCE B (treat it as the base plate):
- Her face, identity, skin tone, bone structure and features — identical.
- HER BODY AS-IS: her exact build, height, weight distribution, shoulder
  width, waist, hips, arms, legs, and overall proportions. DO NOT slim
  her down. DO NOT lengthen her limbs. DO NOT narrow her waist or
  shoulders. DO NOT shrink or enlarge her head. DO NOT change her
  head-to-body ratio. If she is curvy / plus-size / petite / tall /
  short / teenage / has wide hips / has broad shoulders — render her
  EXACTLY as she appears in REFERENCE B. She is NOT a fashion model and
  must NOT be redrawn to look like one. The gown must drape on HER body,
  not on an idealized version.
- Her hair: ${bride.hair}.
- Her exact standing pose: ${bride.pose}.
- Her background: ${bride.background}.
- Her lighting: ${bride.lighting}.
- Camera framing: ${bride.framing}.
Replace ONLY her ${bride.current_outfit} with the wedding gown from REFERENCE A.
The gown must match REFERENCE A in every visible detail:
- Silhouette: ${dress.silhouette}.
- Neckline: ${dress.neckline}.
- Sleeves and shoulders: ${dress.sleeves}. Reproduce these EXACTLY — the
  number, length, fabric, and coverage of sleeves must match REFERENCE A,
  even if doing so contradicts a "default" strapless bridal silhouette.
- Bodice: ${dress.bodice_details}.
- Skirt: ${dress.skirt_details}.
- Train: ${dress.train}.
- Overall palette: ${dress.palette}.
The gown must be lit to match REFERENCE B's lighting — not REFERENCE A's
backdrop — so the composite reads as a single photograph.
Quality targets: photorealistic editorial bridal photography, natural
skin texture preserved with visible pores and subtle highlights, no
plastic or airbrushed look, subtle specular highlights on fabric,
realistic fabric drape and weight, crisp focus on the face, shallow but
not excessive depth of field (≈85 mm, f/4).`;
}

export type EditResult = {
  // Base64-encoded PNG bytes from gpt-image-2.
  b64Png: string;
  // The exact prompt that was sent (for debugging in the admin test page).
  prompt: string;
};

// Retry classification for gpt-image-2 edit failures.
//   moderation_blocked — OpenAI's safety classifier rejected the request. The
//     classifier is non-deterministic on borderline cases (verified against
//     prod: same images that passed locally got rejected 7x in prod), so
//     short-backoff retries clear ~half of these in practice.
//   rate_limited — 429. Long backoff (this rarely fires for image edits but
//     worth handling).
//   upstream_5xx — OpenAI/Cloudflare flapping. The 2026-05-10 16:00–20:00 UTC
//     cluster produced 14 prod failures that a single retry would have cleared.
//   non_retryable — auth errors, malformed inputs, etc.
export type EditErrorClass =
  | "moderation_blocked"
  | "rate_limited"
  | "upstream_5xx"
  | "non_retryable";

export function classifyEditError(status: number, body: string): EditErrorClass {
  if (status === 400 && body.includes("moderation_blocked")) return "moderation_blocked";
  if (status === 429) return "rate_limited";
  if (status >= 500 && status < 600) return "upstream_5xx";
  return "non_retryable";
}

// Backoff schedule per error class (ms). Length controls the max retry count
// for that class.
//   moderation_blocked: one fast retry. The worker falls back to FASHN after
//     this exhausts, and FASHN has been verified to handle the cases OpenAI
//     hard-blocks — adding a second OpenAI retry would just push that
//     fallback ~80s further out for the same probabilistic payoff.
//   upstream_5xx: two slower retries — give OpenAI's origin time to recover.
//   rate_limited: longest waits — 429s for image edits are rare.
// Declared with `let` so retry tests can zero the delays via
// __setRetryDelaysForTesting without sleeping.
let RETRY_DELAYS_MS: Record<EditErrorClass, readonly number[]> = {
  moderation_blocked: [500],
  rate_limited: [5000, 15000],
  upstream_5xx: [2000, 4000],
  non_retryable: [],
};

const PROD_RETRY_DELAYS_MS: Record<EditErrorClass, readonly number[]> = {
  moderation_blocked: [500],
  rate_limited: [5000, 15000],
  upstream_5xx: [2000, 4000],
  non_retryable: [],
};

// Test-only — never call from production code. Lets retry unit tests run
// the loop with zero delay so the suite stays fast.
export function __setRetryDelaysForTesting(
  overrides: Partial<Record<EditErrorClass, readonly number[]>>
): void {
  RETRY_DELAYS_MS = { ...RETRY_DELAYS_MS, ...overrides };
}
export function __resetRetryDelaysForTesting(): void {
  RETRY_DELAYS_MS = { ...PROD_RETRY_DELAYS_MS };
}

// Single edit attempt — runs one POST to /v1/images/edits with pre-fetched
// blobs. Separated from editTryonImage so the retry loop can call it without
// re-fetching the source images on every attempt.
async function singleEditAttempt(
  brideBlob: Blob,
  dressBlob: Blob,
  prompt: string,
  apiKey: string
): Promise<{ ok: true; b64: string } | { ok: false; status: number; body: string }> {
  const form = new FormData();
  form.append("model", EDIT_MODEL);
  form.append("prompt", prompt);
  form.append("quality", EDIT_QUALITY);
  form.append("size", EDIT_SIZE);
  // The /v1/images/edits endpoint accepts multiple image inputs as repeated
  // image[] entries, in the same order the prompt names them (REFERENCE A
  // first, then REFERENCE B).
  form.append("image[]", dressBlob, "dress.png");
  form.append("image[]", brideBlob, "bride.png");

  const resp = await fetch(`${OPENAI_BASE}/images/edits`, {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!resp.ok) {
    const body = await resp.text();
    return { ok: false, status: resp.status, body };
  }

  const data = await resp.json();
  const b64 = data?.data?.[0]?.b64_json;
  if (typeof b64 !== "string") {
    return { ok: false, status: 200, body: "OpenAI edit returned no b64_json" };
  }
  return { ok: true, b64 };
}

// Calls /v1/images/edits with two image inputs (bride + dress) and the
// composed prompt. Returns base64 PNG bytes. ~30–60s synchronous wait per
// attempt; retries on moderation_blocked / 5xx / 429 add up to ~60s more
// in the worst case. Stays well inside the reconcile-cron's 10-minute
// per-fitting timeout.
export async function editTryonImage(params: {
  brideUrl: string;
  dressUrl: string;
  prompt: string;
  apiKey: string;
}): Promise<EditResult> {
  if (OPENAI_MOCK) {
    return { b64Png: mockTinyPng(), prompt: params.prompt };
  }

  const [brideBlob, dressBlob] = await Promise.all([
    fetchAsBlob(params.brideUrl),
    fetchAsBlob(params.dressUrl),
  ]);

  let last: { status: number; body: string } | null = null;
  // attempt 0 is the first try; subsequent attempts use RETRY_DELAYS_MS[cls][n-1].
  for (let attempt = 0; ; attempt++) {
    const result = await singleEditAttempt(brideBlob, dressBlob, params.prompt, params.apiKey);
    if (result.ok) return { b64Png: result.b64, prompt: params.prompt };
    last = { status: result.status, body: result.body };
    const cls = classifyEditError(result.status, result.body);
    const delays = RETRY_DELAYS_MS[cls];
    if (attempt >= delays.length) break;
    const wait = delays[attempt];
    console.error(
      `gpt-image-2 edit attempt ${attempt + 1} failed (${cls}, status ${result.status}); retrying in ${wait}ms`
    );
    await new Promise((r) => setTimeout(r, wait));
  }
  throw new Error(`OpenAI edit error ${last!.status}: ${last!.body}`);
}

async function fetchAsBlob(url: string): Promise<Blob> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`Failed to fetch ${url}: ${resp.status}`);
  const buf = await resp.arrayBuffer();
  // Default to image/png — the OpenAI edits endpoint accepts any common
  // image MIME (jpg/png/webp) and reads the bytes, not the declared type.
  return new Blob([buf], { type: "image/png" });
}

// Smallest valid PNG (1x1 transparent pixel) — used by the mock branch so
// downstream code paths (base64 decode, storage upload, signed URL fetch)
// still work end-to-end without hitting OpenAI.
function mockTinyPng(): string {
  const bytes = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
    0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
    0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
    0x42, 0x60, 0x82,
  ]);
  return encodeBase64(bytes);
}
