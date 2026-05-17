// FASHN API wrapper with a mock mode for staging / CI.
//
// When FASHN_MOCK env var is "1" (set in staging + CI only), we skip the real
// FASHN run+poll loop and synthesize a result:
// - With a dress URL: composite the dress thumb into the lower-right of the
//   bride photo (so each look in a fitting is visibly tied to its dress).
// - Without a dress URL: echo the bride photo unchanged (backwards-compat
//   for older tests and callers that don't have the dress URL handy).
//
// Prod has FASHN_MOCK unset, so real FASHN is always called.

import { encodeBase64 } from "https://deno.land/std@0.224.0/encoding/base64.ts";

export const FASHN_MOCK = Deno.env.get("FASHN_MOCK") === "1";

export type FashnRunParams = {
  garmentUrl: string;
  brideUrl: string;
  apiKey: string;
};

export async function fashnRun(params: FashnRunParams): Promise<{ id: string }> {
  if (FASHN_MOCK) {
    // Deterministic stub job ID; pollers will treat it as "completed".
    return { id: `mock-${crypto.randomUUID()}` };
  }

  const resp = await fetch("https://api.fashn.ai/v1/run", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.apiKey}`,
    },
    body: JSON.stringify({
      model_name: "tryon-max",
      inputs: {
        model_image: params.brideUrl,
        product_image: params.garmentUrl,
        resolution: "1k",
        // "quality" empirically fixes a head-to-body ratio artifact that
        // "balanced" exhibits on slim / teen frames (head rendered too
        // large for the body). Costs ~30-60s more per generation but
        // stays well inside the worker's 10-min timeout and the Pro tier
        // ~400s waitUntil cap.
        generation_mode: "quality",
        output_format: "png",
      },
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`FASHN API error ${resp.status}: ${errText}`);
  }

  const data = await resp.json();
  if (!data.id) throw new Error("No job ID from FASHN");
  return { id: data.id };
}

export type FashnStatus =
  | { status: "processing" }
  | { status: "completed"; outputUrl: string }
  | { status: "failed"; error: string }
  | { status: "rate_limited" };

export async function fashnStatus(
  jobId: string,
  apiKey: string,
  brideUrlForMock: string,
  dressUrlForMock?: string
): Promise<FashnStatus> {
  if (FASHN_MOCK) {
    if (dressUrlForMock) {
      try {
        const composited = await fashnMockComposite(brideUrlForMock, dressUrlForMock);
        return { status: "completed", outputUrl: composited };
      } catch (err) {
        // Staging only: if imagescript can't decode a JPEG variant (progressive,
        // CMYK, odd markers), we still return *something* so the pipeline
        // completes. Structured log so we can see which file breaks.
        const details = {
          jobId,
          err: err instanceof Error ? err.message : String(err),
          stack: err instanceof Error ? err.stack : undefined,
          bride_url: truncateUrl(brideUrlForMock),
          dress_url: truncateUrl(dressUrlForMock),
        };
        console.error("fashnMockComposite failed — echoing bride photo:", JSON.stringify(details));
      }
    }
    return { status: "completed", outputUrl: brideUrlForMock };
  }

  const resp = await fetch(`https://api.fashn.ai/v1/status/${jobId}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (resp.status === 429) return { status: "rate_limited" };

  const data = await resp.json();
  if (data.status === "completed" && data.output?.[0]) {
    return { status: "completed", outputUrl: data.output[0] };
  }
  if (data.status === "failed") {
    return { status: "failed", error: data.error || "unknown reason" };
  }
  return { status: "processing" };
}

// Composite a dress thumbnail into the lower-right corner of the bride photo
// and return a data: URI. Used only in FASHN_MOCK mode so downstream callers
// (poll-tryon) can fetch + upload the bytes through the same path they use
// for real FASHN output URLs.
async function fashnMockComposite(brideUrl: string, dressUrl: string): Promise<string> {
  // Lazy-load imagescript — only paid when the mock branch actually runs.
  const { Image } = await import("https://deno.land/x/imagescript@1.2.17/mod.ts");

  const [brideBuf, dressBuf] = await Promise.all([
    fetch(brideUrl).then((r) => r.arrayBuffer()),
    fetch(dressUrl).then((r) => r.arrayBuffer()),
  ]);

  const bride = await Image.decode(new Uint8Array(brideBuf));
  const dress = await Image.decode(new Uint8Array(dressBuf));

  const targetW = Math.max(1, Math.floor(bride.width * 0.25));
  const targetH = Math.max(1, Math.floor((dress.height * targetW) / dress.width));
  dress.resize(targetW, targetH);

  const margin = Math.max(8, Math.floor(bride.width * 0.02));
  bride.composite(dress, bride.width - targetW - margin, bride.height - targetH - margin);

  const out = await bride.encode();
  return `data:image/png;base64,${encodeBase64(out)}`;
}

// Signed Supabase URLs include a long JWT query string — truncating keeps logs
// readable while still leaving enough of the path to identify which file.
function truncateUrl(url: string): string {
  if (!url) return "";
  const qi = url.indexOf("?");
  return qi === -1 ? url : url.slice(0, qi);
}
