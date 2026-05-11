// Tests for generate-fitting — exercises the real exported handler on paths
// that short-circuit before createClient. Auth + DB logic is validated via
// staging e2e.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");
// TRYON_PROVIDER is now required at module init (Slice 3). Set before
// import so the envelope tests can load the handler.
Deno.env.set("TRYON_PROVIDER", "openai");

const { handler } = await import("./index.ts");

Deno.test("generate-fitting OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("generate-fitting rejects payload missing bride_id", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        salon_id: "s",
        bride_photo_path: "b.jpg",
        dress_ids: ["d1"],
        demo_pin: null,
      }),
    })
  );
  const body = await res.json();
  assertEquals(body.error, "Missing bride_id");
});

Deno.test("generate-fitting rejects payload missing bride_photo_path", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        salon_id: "s",
        bride_id: "b",
        dress_ids: ["d1"],
        demo_pin: null,
      }),
    })
  );
  const body = await res.json();
  assertEquals(body.error, "Missing bride_photo_path or dress_ids");
});

Deno.test("generate-fitting rejects empty dress_ids", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        salon_id: "s",
        bride_id: "b",
        bride_photo_path: "b.jpg",
        dress_ids: [],
        demo_pin: null,
      }),
    })
  );
  const body = await res.json();
  assertEquals(body.error, "Missing bride_photo_path or dress_ids");
});

Deno.test("generate-fitting rejects more than 10 dresses", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        salon_id: "s",
        bride_id: "b",
        bride_photo_path: "b.jpg",
        dress_ids: Array.from({ length: 11 }, (_, i) => `d${i}`),
        demo_pin: null,
      }),
    })
  );
  const body = await res.json();
  assertEquals(body.error, "Max 10 dresses per fitting");
});
