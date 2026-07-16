// Shared auth helpers for edge functions.
// Provides a cached service_role Supabase client and a requireAdmin()
// guard that validates the JWT, checks is_admin, and returns either
// the authenticated user or an error Response.

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { CORS_HEADERS } from "./cors.ts";

const PROJECT_URL = Deno.env.get("PROJECT_URL")!;
const PROJECT_SERVICE_ROLE_KEY = Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!;

let _supabaseAdmin: SupabaseClient | null = null;

/** Cached service_role client -- reuse across warm requests. */
export function getSupabaseAdmin(): SupabaseClient {
  if (!_supabaseAdmin) {
    _supabaseAdmin = createClient(PROJECT_URL, PROJECT_SERVICE_ROLE_KEY);
  }
  return _supabaseAdmin;
}

export interface AuthResult {
  user: Record<string, unknown> | null;
  error: Response | null;
}

/**
 * Authenticate the request and verify the user is an admin.
 * Returns { user, error: null } on success, or { user: null, error: Response } on failure.
 * The caller should return the error Response immediately.
 */
export async function requireAdmin(req: Request): Promise<AuthResult> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return {
      user: null,
      error: new Response(
        JSON.stringify({ message: "Unauthenticated" }),
        { headers: CORS_HEADERS, status: 401 },
      ),
    };
  }

  const token = authHeader.replace("Bearer ", "");
  const {
    data: { user },
    error: authError,
  } = await getSupabaseAdmin().auth.getUser(token);

  if (authError || !user) {
    return {
      user: null,
      error: new Response(
        JSON.stringify({ message: "Unauthenticated" }),
        { headers: CORS_HEADERS, status: 401 },
      ),
    };
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("is_admin")
    .eq("id", user.id)
    .single();

  if (!profile?.is_admin) {
    return {
      user: null,
      error: new Response(
        JSON.stringify({ message: "Forbidden." }),
        { headers: CORS_HEADERS, status: 403 },
      ),
    };
  }

  return { user: user as Record<string, unknown>, error: null };
}
