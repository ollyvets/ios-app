// One-off PWA icon generator. Run when the brand mark changes.
//
//   node scripts/generate-pwa-icons.mjs
//
// Rasterizes the inline SVG into three PNGs consumed by manifest.json:
//   public/icons/icon-192.png          (Android home screen / Lighthouse min)
//   public/icons/icon-512.png          (Android splash + high-density)
//   public/icons/icon-512-maskable.png (Android adaptive icon; content must
//                                       live inside the inner 80% safe zone)
//
// iOS Safari uses the 192 as apple-touch-icon (wired in src/app/layout.tsx).
// The maskable variant keeps more padding around the heart so Android's
// per-launcher crop doesn't chop off the tip.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, "..", "public", "icons");

const ACCENT = "#C9847F";
const WHITE = "#FFFFFF";

// Heart path lifted from the Lucide icon set (MIT). Centered at ~(12, 13)
// on a 24-unit viewport; we scale it to fill the desired fraction below.
const HEART_PATH =
  "M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.29 1.51 4.04 3 5.5l7 7Z";

function svg({ size, heartFraction }) {
  // Heart viewBox is 24. Scale so the heart's bbox is `heartFraction` of the
  // canvas, then center it by translating.
  const heartSize = size * heartFraction;
  const scale = heartSize / 24;
  const offset = (size - heartSize) / 2;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${ACCENT}"/>
  <g transform="translate(${offset}, ${offset}) scale(${scale})">
    <path d="${HEART_PATH}" fill="${WHITE}"/>
  </g>
</svg>`;
}

async function render(filename, size, heartFraction) {
  const xml = svg({ size, heartFraction });
  const outPath = resolve(outDir, filename);
  await sharp(Buffer.from(xml)).png().toFile(outPath);
  console.log(`  ${filename}  (${size}×${size}, heart ${Math.round(heartFraction * 100)}%)`);
}

async function main() {
  await mkdir(outDir, { recursive: true });
  console.log(`Generating icons → ${outDir}`);
  // Standard icons: heart takes ~60% of the canvas.
  await render("icon-192.png", 192, 0.6);
  await render("icon-512.png", 512, 0.6);
  // Maskable: heart at ~48% so the full shape stays inside the 80% safe zone
  // regardless of which mask (circle/squircle/round-rect) the launcher applies.
  await render("icon-512-maskable.png", 512, 0.48);
  console.log("Done.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
