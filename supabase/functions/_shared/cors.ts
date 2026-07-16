// Shared CORS headers and preflight helper for all edge functions.

export const CORS_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
};

export function corsResponse(): Response {
  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}
