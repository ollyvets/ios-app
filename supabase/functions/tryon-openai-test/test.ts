// Envelope tests for tryon-openai-test. DB / OpenAI paths are exercised
// against staging via the admin debug page; these tests cover the
// pre-Supabase request-shape branches.

import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");
Deno.env.set("OPENAI_MOCK", "1");

const { handler, isUuid } = await import("./index.ts");

Deno.test("OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("missing auth header returns 200 with auth error body", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ bride_id: "x", bride_photo_id: "y", dress_id: "z" }),
    })
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertStringIncludes(body.error, "auth token");
});

Deno.test("isUuid accepts canonical UUIDs", () => {
  assertEquals(isUuid("1ff38f26-8efc-4735-9839-c67cf5b39cb9"), true);
});

Deno.test("isUuid rejects malformed strings", () => {
  assertEquals(isUuid(""), false);
  assertEquals(isUuid("not-a-uuid"), false);
  assertEquals(isUuid("1ff38f26-8efc-4735-9839-c67cf5b39cb"), false); // too short
  assertEquals(isUuid("1ff38f26-8efc-4735-9839-c67cf5b39cb9-extra"), false);
});
