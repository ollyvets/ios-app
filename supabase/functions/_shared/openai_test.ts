// Tests for the OpenAI try-on wrapper. Mock branch + the pure prompt
// composer are covered here; live API calls are exercised in staging via
// the tryon-openai-test admin edge function.

import {
  assertEquals,
  assertMatch,
  assertStringIncludes,
} from "https://deno.land/std@0.224.0/assert/mod.ts";

Deno.env.set("OPENAI_MOCK", "1");

const {
  captionBride,
  captionDress,
  classifyEditError,
  composeTryonPrompt,
  editTryonImage,
  OPENAI_MOCK,
} = await import("./openai.ts");

Deno.test("OPENAI_MOCK is true when env is '1'", () => {
  assertEquals(OPENAI_MOCK, true);
});

Deno.test(
  "captionBride in mock mode returns a fixed-shape blob without hitting the network",
  async () => {
    const c = await captionBride("https://example.test/bride.jpg", "unused-key");
    assertEquals(typeof c.pose, "string");
    assertEquals(typeof c.hair, "string");
    assertEquals(typeof c.current_outfit, "string");
    assertEquals(typeof c.background, "string");
    assertEquals(typeof c.lighting, "string");
    assertEquals(typeof c.framing, "string");
  }
);

Deno.test(
  "captionDress in mock mode returns a fixed-shape blob without hitting the network",
  async () => {
    const c = await captionDress("https://example.test/dress.jpg", "unused-key");
    assertEquals(typeof c.silhouette, "string");
    assertEquals(typeof c.neckline, "string");
    assertEquals(typeof c.sleeves, "string");
    assertEquals(typeof c.bodice_details, "string");
    assertEquals(typeof c.skirt_details, "string");
    assertEquals(typeof c.train, "string");
    assertEquals(typeof c.palette, "string");
  }
);

Deno.test("composeTryonPrompt slots the bride caption fields in", () => {
  const bride = {
    pose: "POSE_TOKEN",
    hair: "HAIR_TOKEN",
    current_outfit: "OUTFIT_TOKEN",
    background: "BG_TOKEN",
    lighting: "LIGHT_TOKEN",
    framing: "FRAME_TOKEN",
  };
  const dress = {
    silhouette: "SILHOUETTE_TOKEN",
    neckline: "NECK_TOKEN",
    sleeves: "SLEEVES_TOKEN",
    bodice_details: "BODICE_TOKEN",
    skirt_details: "SKIRT_TOKEN",
    train: "TRAIN_TOKEN",
    palette: "PALETTE_TOKEN",
  };
  const out = composeTryonPrompt(bride, dress);
  for (const tok of [
    "POSE_TOKEN",
    "HAIR_TOKEN",
    "OUTFIT_TOKEN",
    "BG_TOKEN",
    "LIGHT_TOKEN",
    "FRAME_TOKEN",
    "SILHOUETTE_TOKEN",
    "NECK_TOKEN",
    "SLEEVES_TOKEN",
    "BODICE_TOKEN",
    "SKIRT_TOKEN",
    "TRAIN_TOKEN",
    "PALETTE_TOKEN",
  ]) {
    assertStringIncludes(out, tok);
  }
});

Deno.test("composeTryonPrompt keeps the structural scaffolding language", () => {
  const sample = composeTryonPrompt(
    {
      pose: "p",
      hair: "h",
      current_outfit: "o",
      background: "b",
      lighting: "l",
      framing: "f",
    },
    {
      silhouette: "s",
      neckline: "n",
      sleeves: "sl",
      bodice_details: "bd",
      skirt_details: "sd",
      train: "t",
      palette: "pa",
    }
  );
  // The fixed structural anchors must survive any future tweaks to the
  // bride/dress slots — these are what makes the model preserve identity.
  assertStringIncludes(sample, "REFERENCE A");
  assertStringIncludes(sample, "REFERENCE B");
  assertStringIncludes(sample, "STRICTLY preserve");
  assertStringIncludes(sample, "Replace ONLY");
  assertStringIncludes(sample, "photorealistic");
  // Body-shape preservation block — added after empirical testing showed
  // gpt-image-2 slimming plus-size brides toward a fashion-model frame.
  // Assert on substrings that don't span the prompt's hand-wrapped newlines.
  assertStringIncludes(sample, "HER BODY AS-IS");
  assertStringIncludes(sample, "DO NOT slim");
  assertStringIncludes(sample, "NOT a fashion model");
});

Deno.test(
  "editTryonImage in mock mode returns base64 PNG bytes + the prompt verbatim",
  async () => {
    const res = await editTryonImage({
      brideUrl: "https://example.test/bride.jpg",
      dressUrl: "https://example.test/dress.jpg",
      prompt: "PROMPT_TOKEN",
      apiKey: "unused",
    });
    assertEquals(res.prompt, "PROMPT_TOKEN");
    // Valid base64, decodes to something starting with the PNG magic bytes.
    assertMatch(res.b64Png, /^[A-Za-z0-9+/]+=*$/);
    const decoded = Uint8Array.from(atob(res.b64Png), (c) => c.charCodeAt(0));
    // PNG magic: 89 50 4E 47 0D 0A 1A 0A
    assertEquals(decoded[0], 0x89);
    assertEquals(decoded[1], 0x50);
    assertEquals(decoded[2], 0x4e);
    assertEquals(decoded[3], 0x47);
  }
);

Deno.test("classifyEditError routes 400 with moderation_blocked body to retryable class", () => {
  assertEquals(
    classifyEditError(
      400,
      '{"error":{"code":"moderation_blocked","message":"safety_violations=[sexual]"}}'
    ),
    "moderation_blocked"
  );
});

Deno.test("classifyEditError treats other 400s as non-retryable", () => {
  assertEquals(
    classifyEditError(400, '{"error":{"code":"invalid_image","message":"bad input"}}'),
    "non_retryable"
  );
});

Deno.test("classifyEditError routes 429 to rate_limited", () => {
  assertEquals(classifyEditError(429, "Too Many Requests"), "rate_limited");
});

Deno.test("classifyEditError routes 5xx and 520 to upstream_5xx", () => {
  assertEquals(classifyEditError(500, "internal"), "upstream_5xx");
  assertEquals(classifyEditError(502, "bad gateway"), "upstream_5xx");
  assertEquals(classifyEditError(520, "<html>...520: Web server...</html>"), "upstream_5xx");
});

Deno.test("classifyEditError treats 401/403/404 as non-retryable", () => {
  assertEquals(classifyEditError(401, "unauthorized"), "non_retryable");
  assertEquals(classifyEditError(403, "forbidden"), "non_retryable");
  assertEquals(classifyEditError(404, "not found"), "non_retryable");
});

Deno.test("editTryonImage mock ignores the apiKey and URLs entirely", async () => {
  // If the function tried to fetch with these inputs it would throw or
  // return non-PNG bytes. Mock branch must short-circuit before any I/O.
  const res = await editTryonImage({
    brideUrl: "not-a-url",
    dressUrl: "also-not",
    prompt: "x",
    apiKey: "",
  });
  assertEquals(typeof res.b64Png, "string");
  assertEquals(res.b64Png.length > 0, true);
});
