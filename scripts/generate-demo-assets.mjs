#!/usr/bin/env node
// scripts/generate-demo-assets.mjs
//
// Regenerate supabase/functions/validate-demo-pin/assets.generated.ts
// from the JPG files in supabase/functions/validate-demo-pin/assets/.
// Supabase edge deploys bundle only .ts/.js, so the demo seed images
// ship as base64 constants in a generated module.
//
// Run via `npm run generate:demo-assets` after replacing any file.

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ASSET_DIR = "supabase/functions/validate-demo-pin/assets";
const OUT = "supabase/functions/validate-demo-pin/assets.generated.ts";
const FILES = ["bride-1.jpg", "dress-1.jpg", "dress-2.jpg", "dress-3.jpg"];

let out = `// Auto-generated from ./assets/*.jpg — do not edit by hand.
// Supabase edge function deploys bundle only .ts/.js, so the demo seed
// images ship as base64 constants in this module. Regenerate via the
// npm script \`generate:demo-assets\` after replacing any file in
// ./assets/.

import { decodeBase64 } from "https://deno.land/std@0.224.0/encoding/base64.ts";

`;

const entries = [];
for (const f of FILES) {
  const b64 = readFileSync(join(ASSET_DIR, f)).toString("base64");
  const varName = f.replace(/[.-]/g, "_").replace(/_jpg$/, "_jpg");
  out += `const ${varName} = "${b64}";\n\n`;
  entries.push(`  "${f}": decodeBase64(${varName}),`);
}

out += `export const DEMO_ASSETS: Record<string, Uint8Array> = {\n${entries.join("\n")}\n};\n`;

writeFileSync(OUT, out);
console.log(`[generate-demo-assets] wrote ${out.length} bytes → ${OUT}`);
