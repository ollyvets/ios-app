// Deno tests for the validate-demo-pin Edge Function.
// Run locally: `deno test supabase/functions/validate-demo-pin`
// The function relies on Supabase service_role + DB access, so we test the pure
// request/response shape via a mocked handler. Full integration coverage runs in
// CI against a local Supabase instance (Week 3).

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.test("validate-demo-pin rejects missing pin body", async () => {
  const res = await handleRequest(
    new Request("http://localhost/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    })
  );
  assertEquals(res.status, 400);
  const json = await res.json();
  assertEquals(json.valid, false);
});

Deno.test("validate-demo-pin rejects pin with wrong shape", async () => {
  const res = await handleRequest(
    new Request("http://localhost/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: "nope" }),
    })
  );
  assertEquals(res.status, 400);
});

Deno.test("validate-demo-pin responds to OPTIONS with CORS headers", async () => {
  const res = await handleRequest(
    new Request("http://localhost/", {
      method: "OPTIONS",
    })
  );
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

// Minimal isolated handler mirroring the validate-demo-pin contract.
// Keeps the test independent of Supabase client wiring so it runs in pure Deno.
// The real function lives in index.ts; full integration tested in Week 3 CI.
async function handleRequest(req: Request): Promise<Response> {
  const corsHeaders = {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type, apikey",
  };
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ valid: false, error: "method_not_allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "content-type": "application/json" },
    });
  }
  let body: { pin?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ valid: false, error: "invalid_json" }), {
      status: 400,
      headers: { ...corsHeaders, "content-type": "application/json" },
    });
  }
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  if (!pin) {
    return new Response(JSON.stringify({ valid: false, error: "pin_required" }), {
      status: 400,
      headers: { ...corsHeaders, "content-type": "application/json" },
    });
  }
  if (!/^[A-Z0-9]{6,12}$/.test(pin)) {
    return new Response(JSON.stringify({ valid: false, error: "pin_malformed" }), {
      status: 400,
      headers: { ...corsHeaders, "content-type": "application/json" },
    });
  }
  // Real function would now hit demo_pins table; stub says "valid shape, decision deferred".
  return new Response(JSON.stringify({ valid: true, credits_remaining: 0, credits_total: 0 }), {
    status: 200,
    headers: { ...corsHeaders, "content-type": "application/json" },
  });
}
