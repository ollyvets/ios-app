// Tests for poll-tryon — envelope-level only. The poll loop itself hits
// FASHN + Supabase and is exercised via staging preview with FASHN_MOCK=1.

import { assertEquals, assertNotEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");
Deno.env.set("FASHN_API_KEY", "test-fashn-key");
Deno.env.set("FASHN_MOCK", "1");
Deno.env.set("POLL_TRYON_SECRET", "test-poll-secret");

const { handler } = await import("./index.ts");

Deno.test("poll-tryon OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("poll-tryon rejects payload missing fitting_id", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-internal-secret": "test-poll-secret",
      },
      body: JSON.stringify({ salon_id: "s" }),
    })
  );
  const body = await res.json();
  assertEquals(body.error, "Missing required fields");
});

Deno.test("poll-tryon rejects payload missing salon_id", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-internal-secret": "test-poll-secret",
      },
      body: JSON.stringify({ fitting_id: "f" }),
    })
  );
  const body = await res.json();
  assertEquals(body.error, "Missing required fields");
});

Deno.test("poll-tryon rejects request with no auth + no internal secret", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fitting_id: "f", salon_id: "s" }),
    })
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.error, "Missing authorization");
});

Deno.test("poll-tryon rejects request with wrong internal secret", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-internal-secret": "wrong-secret",
      },
      body: JSON.stringify({ fitting_id: "f", salon_id: "s" }),
    })
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  // Falls through to user-JWT branch, which then rejects on missing auth header.
  assertEquals(body.error, "Missing authorization");
});

Deno.test("poll-tryon with valid internal secret bypasses user-JWT check", async () => {
  // Valid internal secret + complete body. Auth gate must accept; downstream
  // logic will then attempt a Supabase query (which will fail in this test
  // env without a real backend), but the response must NOT be one of the
  // auth-rejection error strings.
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-internal-secret": "test-poll-secret",
      },
      body: JSON.stringify({
        fitting_id: "11111111-1111-1111-1111-111111111111",
        salon_id: "22222222-2222-2222-2222-222222222222",
        demo_pin: null,
      }),
    })
  );
  const body = await res.json();
  assertNotEquals(body.error, "Missing authorization");
  assertNotEquals(body.error, "Invalid session");
  assertNotEquals(body.error, "Unauthorized salon");
});
