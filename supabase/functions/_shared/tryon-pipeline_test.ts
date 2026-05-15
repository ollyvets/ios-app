/// <reference lib="deno.ns" />
// Tests for the FASHN fallback path (runFashnTryon). Stubs both the supabase
// client (for the bride_photos/dresses lookups and signed-URL minting) and
// globalThis.fetch (for the FASHN /run + /status + output-URL fetches).
//
// runOpenAITryon already has coverage via openai_test.ts + openai_retry_test.ts;
// the worker's dispatch branch is exercised live on staging.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

// Force fashn.ts to use real-network branch, not the mock composite path.
Deno.env.delete("FASHN_MOCK");
Deno.env.delete("OPENAI_MOCK");

const { runFashnTryon } = await import("./tryon-pipeline.ts");

// Tiny 1x1 PNG to stand in for FASHN's output payload.
const TINY_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

// Build a tiny supabase-client stub. runFashnTryon only touches:
//   client.from("bride_photos").select(...).eq(...).is(...).maybeSingle()
//   client.from("dresses").select(...).eq(...).is(...).maybeSingle()
//   client.storage.from(<bucket>).createSignedUrl(path, ttl)
// Returns a maybeSingle that resolves to whatever was provided per table.
function makeClient(rows: { bride_photos?: unknown; dresses?: unknown }) {
  const chain = (data: unknown) => ({
    select() {
      return this;
    },
    eq() {
      return this;
    },
    is() {
      return this;
    },
    maybeSingle() {
      return Promise.resolve({ data });
    },
  });
  return {
    from(table: string) {
      if (table === "bride_photos") return chain(rows.bride_photos ?? null);
      if (table === "dresses") return chain(rows.dresses ?? null);
      throw new Error(`unexpected from(${table})`);
    },
    storage: {
      from(bucket: string) {
        return {
          createSignedUrl(path: string, _ttl: number) {
            return Promise.resolve({
              data: { signedUrl: `https://signed.test/${bucket}/${path}?token=test` },
            });
          },
        };
      },
    },
  };
}

// Queue stub for globalThis.fetch. Each entry handles one outgoing request;
// runs in FIFO order. Pass `respondFn` if you need to inspect the request URL
// or body before answering.
function installFetchStub(
  responses: Array<((url: string) => Response | Promise<Response>) | Response>
): { calls: { url: string }[]; restore: () => void } {
  const original = globalThis.fetch;
  const calls: { url: string }[] = [];
  const stub: typeof globalThis.fetch = async (input, _init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    calls.push({ url });
    const next = responses.shift();
    if (!next) throw new Error(`fetch stub queue empty (call=${calls.length} url=${url})`);
    if (typeof next === "function") return next(url);
    return next;
  };
  globalThis.fetch = stub;
  return { calls, restore: () => (globalThis.fetch = original) };
}

const baseRows = {
  bride_photos: { id: "bride-uuid", image_path: "salon/photo.jpg" },
  dresses: { id: "dress-uuid", image_path: "salon/dress.jpg" },
};

Deno.test("runFashnTryon happy path returns b64 PNG when FASHN completes", async () => {
  const stub = installFetchStub([
    // POST /v1/run
    new Response(JSON.stringify({ id: "job-123" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
    // GET /v1/status/job-123  (first poll → completed immediately so the test
    // doesn't have to wait 3s)
    new Response(
      JSON.stringify({ status: "completed", output: ["https://cdn.fashn.test/out.png"] }),
      { status: 200, headers: { "content-type": "application/json" } }
    ),
    // GET https://cdn.fashn.test/out.png
    new Response(TINY_PNG_BYTES, {
      status: 200,
      headers: { "content-type": "image/png" },
    }),
  ]);
  try {
    const res = await runFashnTryon(makeClient(baseRows), {
      bridePhotoId: "bride-uuid",
      dressId: "dress-uuid",
      apiKey: "fa-test",
    });
    if (!res.ok) throw new Error(`expected ok, got error: ${res.error}`);
    assertEquals(typeof res.data.b64Png, "string");
    assertEquals(res.data.b64Png.length > 0, true);
    // PNG magic round-trips through base64.
    const decoded = Uint8Array.from(atob(res.data.b64Png), (c) => c.charCodeAt(0));
    assertEquals(decoded[0], 0x89);
    assertEquals(decoded[1], 0x50);
  } finally {
    stub.restore();
  }
});

Deno.test("runFashnTryon returns ok:false when /run errors", async () => {
  const stub = installFetchStub([new Response("FASHN unavailable", { status: 500 })]);
  try {
    const res = await runFashnTryon(makeClient(baseRows), {
      bridePhotoId: "bride-uuid",
      dressId: "dress-uuid",
      apiKey: "fa-test",
    });
    assertEquals(res.ok, false);
    if (!res.ok) {
      assertEquals(res.error.startsWith("FASHN run failed"), true);
    }
  } finally {
    stub.restore();
  }
});

Deno.test("runFashnTryon returns ok:false when status reports failed", async () => {
  const stub = installFetchStub([
    new Response(JSON.stringify({ id: "job-fail" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
    new Response(JSON.stringify({ status: "failed", error: "out of bounds garment" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  ]);
  try {
    const res = await runFashnTryon(makeClient(baseRows), {
      bridePhotoId: "bride-uuid",
      dressId: "dress-uuid",
      apiKey: "fa-test",
    });
    assertEquals(res.ok, false);
    if (!res.ok) {
      assertEquals(res.error.includes("FASHN job failed"), true);
      assertEquals(res.error.includes("out of bounds garment"), true);
    }
  } finally {
    stub.restore();
  }
});

Deno.test("runFashnTryon bails out without calling FASHN if apiKey is empty", async () => {
  const stub = installFetchStub([]);
  try {
    const res = await runFashnTryon(makeClient(baseRows), {
      bridePhotoId: "bride-uuid",
      dressId: "dress-uuid",
      apiKey: "",
    });
    assertEquals(res.ok, false);
    if (!res.ok) assertEquals(res.error, "FASHN_API_KEY is not configured");
    assertEquals(stub.calls.length, 0);
  } finally {
    stub.restore();
  }
});

Deno.test("runFashnTryon returns ok:false when bride photo lookup misses", async () => {
  const stub = installFetchStub([]);
  try {
    const res = await runFashnTryon(makeClient({ bride_photos: null, dresses: baseRows.dresses }), {
      bridePhotoId: "missing-uuid",
      dressId: "dress-uuid",
      apiKey: "fa-test",
    });
    assertEquals(res.ok, false);
    if (!res.ok) assertEquals(res.error, "Bride photo not found");
    assertEquals(stub.calls.length, 0, "must not call FASHN when inputs unresolved");
  } finally {
    stub.restore();
  }
});
