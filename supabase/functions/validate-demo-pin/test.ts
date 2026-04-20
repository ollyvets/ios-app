// Tests for validate-demo-pin — exercises the real exported handler.
// DB-dependent paths (valid/expired/exhausted PIN) require a live Supabase
// and are covered by staging e2e; these tests cover request-envelope logic
// that short-circuits before createClient is called.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");
Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");

const { handler } = await import("./index.ts");

Deno.test("validate-demo-pin OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("validate-demo-pin rejects missing pin field with 400", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    })
  );
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.valid, false);
  assertEquals(body.error, "Missing PIN");
});

Deno.test("validate-demo-pin rejects malformed pin shape with 400", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: "short" }),
    })
  );
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.error, "Invalid PIN format");
});

Deno.test("validate-demo-pin rejects non-string pin with 400", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ pin: 12345678 }),
    })
  );
  assertEquals(res.status, 400);
});
