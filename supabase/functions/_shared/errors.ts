// Semantic error response factory.
// Every function returns a Response with correct HTTP status + CORS headers.
// internalError() logs the real error and returns a generic message — never
// leak stack traces or file paths to clients.

import { CORS_HEADERS } from "./cors.ts";

function json(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), { headers: CORS_HEADERS, status });
}

export function badRequest(msg: string): Response {
  return json({ message: msg }, 400);
}

export function unauthenticated(): Response {
  return json({ message: "Unauthenticated" }, 401);
}

export function forbidden(): Response {
  return json({ message: "Forbidden" }, 403);
}

export function notFound(msg = "Not found"): Response {
  return json({ message: msg }, 404);
}

export function methodNotAllowed(): Response {
  return json({ message: "Method not allowed" }, 405);
}

export function conflict(msg: string): Response {
  return json({ message: msg }, 409);
}

export function validationFailed(errors: Record<string, string[]>): Response {
  return json({ message: "Validation failed", errors }, 422);
}

export function internalError(err: unknown): Response {
  console.error("Internal server error:", err);
  return json({ message: "Internal server error" }, 500);
}
