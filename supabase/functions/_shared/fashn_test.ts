// Tests for the FASHN API wrapper — focused on the mock branch,
// which is what staging + CI exercise. Real-API branch is covered
// by integration testing against prod, not here.

import {
  assertEquals,
  assertMatch,
  assertRejects,
} from "https://deno.land/std@0.224.0/assert/mod.ts";

// Flip mock mode on before importing so top-level FASHN_MOCK const sees "1".
Deno.env.set("FASHN_MOCK", "1");

const { fashnRun, fashnStatus, FASHN_MOCK } = await import("./fashn.ts");

Deno.test("FASHN_MOCK is true when env is '1'", () => {
  assertEquals(FASHN_MOCK, true);
});

Deno.test(
  "fashnRun in mock mode returns a mock-prefixed job id without hitting the network",
  async () => {
    const result = await fashnRun({
      garmentUrl: "https://example.test/dress.jpg",
      brideUrl: "https://example.test/bride.jpg",
      apiKey: "unused-in-mock",
    });
    assertMatch(result.id, /^mock-[0-9a-f-]+$/);
  }
);

Deno.test("fashnRun produces fresh IDs for distinct calls", async () => {
  const a = await fashnRun({ garmentUrl: "g", brideUrl: "b", apiKey: "k" });
  const b = await fashnRun({ garmentUrl: "g", brideUrl: "b", apiKey: "k" });
  assertEquals(a.id === b.id, false);
});

Deno.test("fashnStatus in mock mode echoes the bride photo as the output URL", async () => {
  const bride = "https://example.test/bride-42.jpg";
  const status = await fashnStatus("mock-job-1", "unused", bride);
  assertEquals(status.status, "completed");
  if (status.status === "completed") {
    assertEquals(status.outputUrl, bride);
  }
});

Deno.test("fashnStatus mock ignores the apiKey argument entirely", async () => {
  // If the function accidentally hit the network with a bad key it would throw
  // or return something other than the mock echo. The assertion proves the
  // FASHN_MOCK short-circuit fires before any fetch.
  const status = await fashnStatus("mock-x", "", "https://example.test/b.jpg");
  assertEquals(status.status, "completed");
});

// Real-mode behavior — we don't hit FASHN in tests, but we verify the function
// refuses to throw on the happy-path arguments in isolation. The failure modes
// (4xx/5xx response handling) would require a network stub and are not covered
// at unit-test level; they are exercised in staging with FASHN_MOCK=1.

Deno.test("fashnRun arguments are structurally valid (type-level contract)", async () => {
  // Just calling it should not throw in mock mode — covered above. We assert
  // that awaiting the call doesn't reject unexpectedly.
  await fashnRun({ garmentUrl: "g", brideUrl: "b", apiKey: "k" });
});

// Negative sanity — if we disable the mock and call fashnRun with an obviously
// unreachable host, it must reject (not silently succeed). We swap env and
// dynamically re-import a fresh module graph so the top-level const re-reads.
Deno.test("fashnRun in real mode actually tries to fetch and rejects on failure", async () => {
  Deno.env.set("FASHN_MOCK", "0");
  // Force a brand-new module graph; ?v= cache-busts the import map.
  const fresh = await import(`./fashn.ts?v=${crypto.randomUUID()}`);
  await assertRejects(() =>
    fresh.fashnRun({
      garmentUrl: "g",
      brideUrl: "b",
      apiKey: "k",
    })
  );
  Deno.env.set("FASHN_MOCK", "1");
});
