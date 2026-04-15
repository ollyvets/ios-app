const ALLOWED_ORIGINS = [
  "https://salon.ibride.online",
  "https://ibride-salon.web.app",
  "https://studio.ibride.online",
  "http://localhost:3000",
];

export function getAllowedOrigin(req: Request): string {
  const origin = req.headers.get("Origin") || "";
  return ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
}

export function corsHeaders(origin: string) {
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type, x-app-token",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
}
