// Envelope tests for tryon-openai-worker. Pre-DB branches only — full path
// is exercised against staging via a real fitting.

import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");
Deno.env.set("OPENAI_MOCK", "1");
Deno.env.set("TRYON_WORKER_SECRET", "shh");

const { handler, isUuid } = await import("./index.ts");

Deno.test("OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("missing x-worker-secret returns 401", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ fitting_image_id: "00000000-0000-0000-0000-000000000000" }),
    })
  );
  assertEquals(res.status, 401);
  const body = await res.json();
  assertStringIncludes(body.error, "Unauthorized");
});

Deno.test("wrong secret returns 401", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json", "x-worker-secret": "nope" },
      body: JSON.stringify({ fitting_image_id: "00000000-0000-0000-0000-000000000000" }),
    })
  );
  assertEquals(res.status, 401);
});

Deno.test("missing fitting_image_id returns 200 with validation error", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json", "x-worker-secret": "shh" },
      body: JSON.stringify({}),
    })
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertStringIncludes(body.error, "uuid");
});

Deno.test("valid request returns 200 with accepted ack (synchronous shape)", async () => {
  // Body validation passes. Without a real Supabase URL the background work
  // will fail, but the response is the ack — that's the contract under test.
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json", "x-worker-secret": "shh" },
      body: JSON.stringify({ fitting_image_id: "1ff38f26-8efc-4735-9839-c67cf5b39cb9" }),
    })
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(body.accepted, true);
  assertEquals(body.fitting_image_id, "1ff38f26-8efc-4735-9839-c67cf5b39cb9");
});

Deno.test("isUuid is strict", () => {
  assertEquals(isUuid("1ff38f26-8efc-4735-9839-c67cf5b39cb9"), true);
  assertEquals(isUuid("not-a-uuid"), false);
  assertEquals(isUuid(""), false);
});
