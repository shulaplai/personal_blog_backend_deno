// ============================================================================
// Supabase Edge Function: auth
// Handles: GET /auth/me, POST /auth/login, POST /auth/logout
//
// Thin wrapper around Supabase Auth that returns the enriched user object
// with `is_admin` from public.users.
// ============================================================================

import { createClient } from "@supabase/supabase-js";
import { CORS_HEADERS, corsResponse } from "../_shared/cors.ts";
import { getSupabaseAdmin } from "../_shared/auth.ts";

const PROJECT_URL = Deno.env.get("PROJECT_URL")!;
const PROJECT_ANON_KEY = Deno.env.get("PROJECT_ANON_KEY")!;

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;

  if (method === "OPTIONS") {
    return corsResponse();
  }

  const path = url.pathname.replace(/^\/auth\/?/, "");

  try {
    switch (method) {
      case "GET": {
        if (path === "me" || path === "") {
          return await handleMe(req);
        }
        return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
      }
      case "POST": {
        if (path === "login") {
          return await handleLogin(req);
        }
        if (path === "logout") {
          return await handleLogout(req);
        }
        return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
      }
      default:
        return new Response(JSON.stringify({ message: "Method not allowed" }), { headers: CORS_HEADERS, status: 405 });
    }
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(error) }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }
});

// GET /auth/me — returns enriched user with is_admin from public.users
async function handleMe(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers: CORS_HEADERS, status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error } = await getSupabaseAdmin().auth.getUser(token);

  if (error || !user) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers: CORS_HEADERS, status: 401 });
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("id, name, email, is_admin, created_at")
    .eq("id", user.id)
    .single();

  return new Response(JSON.stringify({ data: profile || user }), { headers: CORS_HEADERS, status: 200 });
}

// POST /auth/login — proxy to Supabase Auth and enrich with user data
async function handleLogin(req: Request) {
  const body = await req.json();
  const { email, password } = body;

  if (!email || !password) {
    return new Response(
      JSON.stringify({ message: "The email and password fields are required." }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const authClient = createClient(PROJECT_URL, PROJECT_ANON_KEY);
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    return new Response(JSON.stringify({ message: "Invalid credentials" }), { headers: CORS_HEADERS, status: 401 });
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("id, name, email, is_admin, created_at")
    .eq("id", data.user.id)
    .single();

  return new Response(
    JSON.stringify({
      data: {
        user: profile || data.user,
        token: data.session?.access_token,
      },
    }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

// POST /auth/logout — proxy to Supabase Auth
async function handleLogout(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers: CORS_HEADERS, status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");
  const { error } = await getSupabaseAdmin().auth.admin.signOut(token);

  if (error) {
    return new Response(JSON.stringify({ message: "Logout failed" }), { headers: CORS_HEADERS, status: 500 });
  }

  return new Response(JSON.stringify({ message: "Logged out successfully" }), { headers: CORS_HEADERS, status: 200 });
}
