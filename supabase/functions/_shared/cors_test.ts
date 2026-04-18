// deno-lint-ignore-file no-explicit-any
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { getAllowedOrigin } from "./cors.ts";

function req(origin: string | null): Request {
  return new Request("https://example.test", {
    headers: origin ? { Origin: origin } : {},
  });
}

Deno.test("getAllowedOrigin echoes exact production origins", () => {
  for (const o of [
    "https://salon.ibride.online",
    "https://ibride-salon.web.app",
    "https://studio.ibride.online",
    "http://localhost:3000",
  ]) {
    assertEquals(getAllowedOrigin(req(o)), o);
  }
});

Deno.test("getAllowedOrigin echoes Firebase preview channel origins", () => {
  assertEquals(
    getAllowedOrigin(req("https://ibride-salon--pr-2-ta75s3wj.web.app")),
    "https://ibride-salon--pr-2-ta75s3wj.web.app"
  );
  assertEquals(
    getAllowedOrigin(req("https://ibride-salon--pr-123-abc123.web.app")),
    "https://ibride-salon--pr-123-abc123.web.app"
  );
});

Deno.test("getAllowedOrigin rejects lookalike preview origins", () => {
  const fallback = "https://salon.ibride.online";
  // Different site prefix.
  assertEquals(getAllowedOrigin(req("https://evil-salon--pr-1-abc.web.app")), fallback);
  // Extra suffix (homograph attack surface).
  assertEquals(getAllowedOrigin(req("https://ibride-salon--pr-1-abc.web.app.evil.com")), fallback);
  // Uppercase in hash.
  assertEquals(getAllowedOrigin(req("https://ibride-salon--pr-1-ABC.web.app")), fallback);
});

Deno.test("getAllowedOrigin falls back when origin missing or unknown", () => {
  const fallback = "https://salon.ibride.online";
  assertEquals(getAllowedOrigin(req(null)), fallback);
  assertEquals(getAllowedOrigin(req("https://random.example.com")), fallback);
});
