// FASHN API wrapper with a mock mode for staging / CI.
//
// When FASHN_MOCK env var is "1" (set in staging + CI only), we skip the real
// FASHN run+poll loop and return the input bride photo as the synthetic result.
// This keeps the full Edge Function pipeline exercised end-to-end (storage upload,
// DB status updates, CAS finalize) without burning real FASHN credits per test run.
//
// Prod has FASHN_MOCK unset, so real FASHN is always called.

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
        generation_mode: "balanced",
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
  brideUrlForMock: string
): Promise<FashnStatus> {
  if (FASHN_MOCK) {
    // Echo the bride photo as the "generated" image. Frontend displays it as a result,
    // which exercises the full display pipeline (signed URLs, image rendering, etc).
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
