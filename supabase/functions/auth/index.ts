// Supabase Edge Function: auth
// Handles: GET /auth/me, POST /auth/login, POST /auth/logout
//
// Thin wrapper around Supabase Auth that returns the enriched user object
// with `is_admin` from public.users.

import { createClient } from "@supabase/supabase-js";
import { CORS_HEADERS, corsResponse } from "../_shared/cors.ts";
import { getSupabaseAdmin, getBearerToken } from "../_shared/auth.ts";
import { unauthenticated, notFound, methodNotAllowed, validationFailed } from "../_shared/errors.ts";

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
        if (path === "me" || path === "") return handleMe(req);
        return notFound();
      }
      case "POST": {
        if (path === "login") return handleLogin(req);
        if (path === "logout") return handleLogout(req);
        return notFound();
      }
      default:
        return methodNotAllowed();
    }
  } catch (err) {
    console.error("Auth error:", err);
    return new Response(
      JSON.stringify({ message: "Internal server error" }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }
});

// GET /auth/me — returns enriched user with is_admin from public.users
async function handleMe(req: Request) {
  const token = getBearerToken(req);
  if (!token) {
    return unauthenticated();
  }

  const { data: { user }, error } = await getSupabaseAdmin().auth.getUser(token);

  if (error || !user) {
    return unauthenticated();
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("id, name, email, is_admin, created_at")
    .eq("id", user.id)
    .single();

  return new Response(
    JSON.stringify({ data: profile || user }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

// POST /auth/login — proxy to Supabase Auth and enrich with user data
async function handleLogin(req: Request) {
  const body = await req.json();
  const { email, password } = body;

  if (!email || !password) {
    return validationFailed({
      email: !email ? ["Email is required"] : [],
      password: !password ? ["Password is required"] : [],
    });
  }

  const authClient = createClient(PROJECT_URL, PROJECT_ANON_KEY);
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    return unauthenticated();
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
  const token = getBearerToken(req);
  if (!token) {
    return unauthenticated();
  }

  const { error } = await getSupabaseAdmin().auth.admin.signOut(token);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Logout failed" }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(
    JSON.stringify({ message: "Logged out successfully" }),
    { headers: CORS_HEADERS, status: 200 },
  );
}
