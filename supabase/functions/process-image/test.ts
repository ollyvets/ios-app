// Tests for process-image — envelope-level only. Full pipeline (FASHN
// submit → poll → storage upload → CAS finalize) runs in staging with
// FASHN_MOCK=1 and is exercised by the preview smoke-test gate.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");
Deno.env.set("FASHN_API_KEY", "test-fashn-key");
Deno.env.set("FASHN_MOCK", "1");

const { handler } = await import("./index.ts");

Deno.test("process-image OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("process-image rejects malformed JSON body with 400", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "not-json",
    })
  );
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.error, "Invalid JSON body");
});

Deno.test("process-image rejects payload missing fitting_image_id", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fitting_id: "fid",
        dress_id: "did",
        garment_url: "g",
        bride_photo_url: "b",
        salon_id: "s",
        demo_pin: null,
      }),
    })
  );
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.error, "Missing required fields");
});

Deno.test("process-image rejects payload missing salon_id", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fitting_image_id: "iid",
        fitting_id: "fid",
        dress_id: "did",
        garment_url: "g",
        bride_photo_url: "b",
        demo_pin: null,
      }),
    })
  );
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.error, "Missing required fields");
});
