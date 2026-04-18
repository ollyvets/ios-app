// Tests for submit-tryon — exercises the real exported handler on paths that
// short-circuit before createClient. Deep paths (FASHN invocation, DB updates)
// require a live stack and are exercised via the staging preview pipeline.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");
Deno.env.set("FASHN_API_KEY", "test-fashn-key");
Deno.env.set("FASHN_MOCK", "1");

const { handler } = await import("./index.ts");

Deno.test("submit-tryon OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("submit-tryon returns error when fitting_image_id is missing", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fitting_id: "fid",
        garment_url: "g",
        bride_photo_url: "b",
      }),
    })
  );
  const body = await res.json();
  assertEquals(body.error, "Missing required fields");
});

Deno.test("submit-tryon returns error when bride_photo_url is missing", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fitting_image_id: "iid",
        fitting_id: "fid",
        garment_url: "g",
      }),
    })
  );
  const body = await res.json();
  assertEquals(body.error, "Missing required fields");
});

Deno.test("submit-tryon handles malformed JSON body without crashing", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "not-json",
    })
  );
  // Falls through to the outer try/catch in the handler.
  assertEquals(res.status, 200);
  const body = await res.json();
  assertEquals(typeof body.error, "string");
});
