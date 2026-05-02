// Envelope tests for admin-create-salon. DB-dependent paths (createUser,
// is_admin lookup) are covered by staging smoke; these tests cover the
// request-shape + helper logic that short-circuits before Supabase is hit.

import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("SUPABASE_URL", "https://test.supabase.co");
Deno.env.set("SUPABASE_ANON_KEY", "test-anon-key");
Deno.env.set("SERVICE_ROLE_KEY", "test-service-role-key");

const { handler, isValidEmail, generatePassword } = await import("./index.ts");

Deno.test("OPTIONS returns CORS headers", async () => {
  const res = await handler(new Request("http://local/", { method: "OPTIONS" }));
  assertEquals(res.status, 200);
  assertEquals(res.headers.get("access-control-allow-methods")?.includes("POST"), true);
});

Deno.test("missing auth header returns 200 with error body", async () => {
  // Reserving non-2xx for truly unexpected faults so supabase-js surfaces
  // the error message rather than its generic FunctionsHttpError string.
  const res = await handler(
    new Request("http://local/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@b.co", salon_name: "A" }),
    })
  );
  assertEquals(res.status, 200);
  const body = await res.json();
  assertStringIncludes(body.error, "auth token");
});

Deno.test("isValidEmail accepts common formats", () => {
  assertEquals(isValidEmail("a@b.co"), true);
  assertEquals(isValidEmail("first.last+tag@sub.example.com"), true);
});

Deno.test("isValidEmail rejects malformed", () => {
  assertEquals(isValidEmail(""), false);
  assertEquals(isValidEmail("nope"), false);
  assertEquals(isValidEmail("a@b"), false);
  assertEquals(isValidEmail("a @b.co"), false);
  assertEquals(isValidEmail("a@b.c"), false);
});

Deno.test("generatePassword has requested length", () => {
  for (const n of [12, 16, 20, 32]) {
    assertEquals(generatePassword(n).length, n);
  }
});

Deno.test("generatePassword uses URL-safe alphabet only", () => {
  const pw = generatePassword(100);
  // No +, /, =, or whitespace — url-safe base64 variant.
  assertEquals(/^[A-Za-z0-9_-]+$/.test(pw), true);
});

Deno.test("generatePassword is non-deterministic", () => {
  const a = generatePassword(20);
  const b = generatePassword(20);
  assertEquals(a === b, false);
});
