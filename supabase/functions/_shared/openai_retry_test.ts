// Retry-loop tests for editTryonImage. Lives in a separate file from
// openai_test.ts because that file sets OPENAI_MOCK=1, which short-circuits
// the retry path. Here OPENAI_MOCK stays unset and we stub globalThis.fetch
// to drive the retry state machine deterministically.

import { assertEquals, assertRejects } from "https://deno.land/std@0.224.0/assert/mod.ts";

// Make sure OPENAI_MOCK is NOT "1" before importing — the module captures it
// at load time (export const OPENAI_MOCK).
Deno.env.delete("OPENAI_MOCK");

const { editTryonImage, __setRetryDelaysForTesting, __resetRetryDelaysForTesting } =
  await import("./openai.ts");

// Zero out delays so retry tests don't actually sleep.
__setRetryDelaysForTesting({
  moderation_blocked: [0, 0],
  rate_limited: [0, 0],
  upstream_5xx: [0, 0],
});

// Tiny 1×1 PNG used as the "successful" response payload from the fake
// OpenAI endpoint. The exact bytes don't matter — editTryonImage just
// passes b64_json through to the caller.
const FAKE_B64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

function makeOkResponse(): Response {
  return new Response(JSON.stringify({ data: [{ b64_json: FAKE_B64 }] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function makeModerationBlockedResponse(): Response {
  return new Response(
    JSON.stringify({
      error: {
        message: "Your request was rejected by the safety system.",
        type: "image_generation_user_error",
        param: null,
        code: "moderation_blocked",
      },
    }),
    { status: 400, headers: { "content-type": "application/json" } }
  );
}

function make520Response(): Response {
  return new Response(
    "<!DOCTYPE html><title>api.openai.com | 520: Web server is returning an unknown error</title>",
    { status: 520, headers: { "content-type": "text/html" } }
  );
}

function makeAuthErrorResponse(): Response {
  return new Response(
    JSON.stringify({ error: { message: "Invalid API key", code: "invalid_api_key" } }),
    {
      status: 401,
      headers: { "content-type": "application/json" },
    }
  );
}

// Helper — installs a fetch stub that returns the queued responses in order.
// Image-source fetches (data: URLs in the test) are handled by Deno's real
// fetch since data: URLs resolve locally without hitting the network.
function installEditOnlyFetchStub(responses: Response[]): { calls: number; restore: () => void } {
  const original = globalThis.fetch;
  const state = { calls: 0, restore: () => {} };
  const stub: typeof globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    // Pass through fetches for the source images (data: URLs).
    if (url.startsWith("data:")) return original(input, init);
    // Anything else (the edits endpoint) is served from the queue.
    state.calls++;
    const next = responses.shift();
    if (!next) throw new Error("fetch stub queue exhausted (calls=" + state.calls + ")");
    return next;
  };
  globalThis.fetch = stub;
  state.restore = () => {
    globalThis.fetch = original;
  };
  return state;
}

// Tiny 1×1 PNG bytes encoded into a data URL so fetchAsBlob can read it
// without spinning up an HTTP server.
const TINY_PNG_DATA_URL = "data:image/png;base64," + FAKE_B64;

function editParams() {
  return {
    brideUrl: TINY_PNG_DATA_URL,
    dressUrl: TINY_PNG_DATA_URL,
    prompt: "test prompt",
    apiKey: "test-key",
  };
}

Deno.test("editTryonImage returns on the first attempt when fetch returns 200", async () => {
  const stub = installEditOnlyFetchStub([makeOkResponse()]);
  try {
    const res = await editTryonImage(editParams());
    assertEquals(res.b64Png, FAKE_B64);
    assertEquals(res.prompt, "test prompt");
    assertEquals(stub.calls, 1);
  } finally {
    stub.restore();
  }
});

Deno.test(
  "editTryonImage retries moderation_blocked and returns success on attempt 3",
  async () => {
    const stub = installEditOnlyFetchStub([
      makeModerationBlockedResponse(),
      makeModerationBlockedResponse(),
      makeOkResponse(),
    ]);
    try {
      const res = await editTryonImage(editParams());
      assertEquals(res.b64Png, FAKE_B64);
      assertEquals(stub.calls, 3, "expected 3 calls (2 retries after first block)");
    } finally {
      stub.restore();
    }
  }
);

Deno.test("editTryonImage retries 520 upstream and returns success on attempt 2", async () => {
  const stub = installEditOnlyFetchStub([make520Response(), makeOkResponse()]);
  try {
    const res = await editTryonImage(editParams());
    assertEquals(res.b64Png, FAKE_B64);
    assertEquals(stub.calls, 2, "expected 2 calls (1 retry after 520)");
  } finally {
    stub.restore();
  }
});

Deno.test("editTryonImage gives up after MAX_ATTEMPTS moderation_blocked and throws", async () => {
  const stub = installEditOnlyFetchStub([
    makeModerationBlockedResponse(),
    makeModerationBlockedResponse(),
    makeModerationBlockedResponse(),
  ]);
  try {
    await assertRejects(() => editTryonImage(editParams()), Error, "OpenAI edit error 400");
    assertEquals(stub.calls, 3, "expected exactly 3 attempts (1 + 2 retries)");
  } finally {
    stub.restore();
  }
});

Deno.test("editTryonImage gives up after MAX_ATTEMPTS upstream 5xx and throws", async () => {
  const stub = installEditOnlyFetchStub([make520Response(), make520Response(), make520Response()]);
  try {
    await assertRejects(() => editTryonImage(editParams()), Error, "OpenAI edit error 520");
    assertEquals(stub.calls, 3);
  } finally {
    stub.restore();
  }
});

Deno.test("editTryonImage does NOT retry on 401 — auth error is non-retryable", async () => {
  const stub = installEditOnlyFetchStub([makeAuthErrorResponse()]);
  try {
    await assertRejects(() => editTryonImage(editParams()), Error, "OpenAI edit error 401");
    assertEquals(stub.calls, 1, "expected exactly 1 attempt — 401 must not retry");
  } finally {
    stub.restore();
  }
});

Deno.test("editTryonImage does NOT retry on a non-moderation 400 (other 4xx)", async () => {
  const stub = installEditOnlyFetchStub([
    new Response(JSON.stringify({ error: { code: "invalid_image", message: "bad" } }), {
      status: 400,
      headers: { "content-type": "application/json" },
    }),
  ]);
  try {
    await assertRejects(() => editTryonImage(editParams()), Error, "OpenAI edit error 400");
    assertEquals(stub.calls, 1, "expected exactly 1 attempt — non-moderation 400 must not retry");
  } finally {
    stub.restore();
  }
});

// Cleanup — restore prod delays so any later test files in the same Deno
// run aren't affected by the override.
Deno.test("cleanup — restore prod retry delays", () => {
  __resetRetryDelaysForTesting();
});
