// Envelope tests for admin-update-salon. DB-dependent happy-path (successful
// UPDATE, credit_transactions insert) is covered by E2E against staging.

import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");

const { handler, isUuid } = await import("./index.ts");

Deno.test("OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("missing auth returns 200 error body", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ salon_id: "x", delta: 50 }),
    })
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertStringIncludes(body.error, "auth token");
});

Deno.test("isUuid accepts valid uuids", () => {
  assertEquals(isUuid("189ec3c1-619b-4a59-9521-89a570d4fea5"), true);
  assertEquals(isUuid("00000000-0000-0000-0000-000000000000"), true);
});

Deno.test("isUuid rejects malformed strings", () => {
  assertEquals(isUuid(""), false);
  assertEquals(isUuid("not-a-uuid"), false);
  assertEquals(isUuid("189ec3c1619b4a59952189a570d4fea5"), false); // no dashes
  assertEquals(isUuid("189ec3c1-619b-4a59-9521-89a570d4fea"), false); // short
  assertEquals(isUuid("189ec3c1-619b-4a59-9521-89a570d4fea5x"), false); // long
});
