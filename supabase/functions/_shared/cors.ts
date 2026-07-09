const EXACT_ORIGINS = [
  "https://salon.ibride.online",
  "https://ibride-salon.web.app",
  "https://studio.ibride.online",
  "http://localhost:3000",
  "capacitor://localhost"
];

// Firebase Hosting preview channels created by .github/workflows/deploy-preview.yml
// (format: https://ibride-salon--pr-<N>-<hash>.web.app).
const PREVIEW_ORIGIN_RE = /^https:\/\/ibride-salon--pr-\d+-[a-z0-9]+\.web\.app$/;

function isAllowedOrigin(origin: string): boolean {
  return EXACT_ORIGINS.includes(origin) || PREVIEW_ORIGIN_RE.test(origin);
}

export function getAllowedOrigin(req: Request): string {
  const origin = req.headers.get("Origin") || "";
  return isAllowedOrigin(origin) ? origin : EXACT_ORIGINS[0];
}

export function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-app-token",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
