// Shared E2E image fixtures. Reuse the bundled demo-seed JPGs as test
// upload payloads so any leftover rows between reset:staging runs show
// real photos instead of an empty 1×1 frame.
//
// The `catalog-silent-upload-error` spec intentionally keeps its 1×1
// PNG because it intercepts the upload before bytes reach storage —
// no persistent artifact to worry about there.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ASSET_DIR = resolve(__dirname, "../../supabase/functions/validate-demo-pin/assets");

export const BRIDE_JPG = readFileSync(resolve(ASSET_DIR, "bride-1.jpg"));
export const DRESS_JPG = readFileSync(resolve(ASSET_DIR, "dress-1.jpg"));
