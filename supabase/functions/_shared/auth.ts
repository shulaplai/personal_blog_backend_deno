// Shared auth helpers for edge functions.
// Provides a cached service_role Supabase client, requireAdmin() guard,
// and a getBearerToken() helper.

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { CORS_HEADERS } from "./cors.ts";
import { unauthenticated, forbidden } from "./errors.ts";

function getEnv(key: string): string {
  const value = Deno.env.get(key);
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

let _supabaseAdmin: SupabaseClient | null = null;

/** Cached service_role client — validated env vars, reused across warm requests. */
export function getSupabaseAdmin(): SupabaseClient {
  if (!_supabaseAdmin) {
    const url = getEnv("PROJECT_URL");
    const key = getEnv("PROJECT_SERVICE_ROLE_KEY");
    _supabaseAdmin = createClient(url, key);
  }
  return _supabaseAdmin;
}

/** Extract Bearer token from Authorization header, or null. */
export function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;
  return authHeader.replace("Bearer ", "");
}

export interface AuthResult {
  user: Record<string, unknown> | null;
  error: Response | null;
}

/**
 * Authenticate the request and verify the user is an admin.
 * Returns { user, error: null } on success, or { user: null, error: Response } on failure.
 */
export async function requireAdmin(req: Request): Promise<AuthResult> {
  const token = getBearerToken(req);
  if (!token) {
    return { user: null, error: unauthenticated() };
  }

  const {
    data: { user },
    error: authError,
  } = await getSupabaseAdmin().auth.getUser(token);

  if (authError || !user) {
    return { user: null, error: unauthenticated() };
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("is_admin")
    .eq("id", user.id)
    .single();

  if (!profile?.is_admin) {
    return { user: null, error: forbidden() };
  }

  return { user: user as Record<string, unknown>, error: null };
}
