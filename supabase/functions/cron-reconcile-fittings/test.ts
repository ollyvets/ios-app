// Tests for cron-reconcile-fittings — exercises the handler on paths that
// short-circuit before createClient. The DB + poll-tryon interactions require
// a live stack and are exercised via the staging preview pipeline.

import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");
Deno.env.set("RECONCILE_CRON_SECRET", "test-secret");

const { handler } = await import("./index.ts");

Deno.test("cron-reconcile OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("cron-reconcile rejects missing secret", async () => {
  const res = await handler(new Request("http://local/", { method: "POST" }));
  assertEquals(res.status, 401);
  const body = await res.json();
  assertEquals(body.error, "Unauthorized");
});

Deno.test("cron-reconcile rejects wrong secret", async () => {
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "x-reconcile-secret": "wrong" },
    })
  );
  assertEquals(res.status, 401);
  const body = await res.json();
  assertEquals(body.error, "Unauthorized");
});
