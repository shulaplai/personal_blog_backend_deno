// ============================================================================
// Supabase Edge Function: auth
// Handles: GET /auth/me, POST /auth/login, POST /auth/logout
//
// This is an optional thin wrapper around Supabase Auth that returns
// the enriched user object with `is_admin` from public.users.
// ============================================================================

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  };

  if (method === "OPTIONS") {
    return new Response(null, { headers, status: 204 });
  }

  const path = url.pathname.replace(/^\/auth\/?/, "");

  try {
    switch (method) {
      case "GET": {
        if (path === "me" || path === "") {
          return await handleMe(req, headers);
        }
        return new Response(JSON.stringify({ message: "Not found" }), { headers, status: 404 });
      }
      case "POST": {
        if (path === "login") {
          return await handleLogin(req, headers);
        }
        if (path === "logout") {
          return await handleLogout(req, headers);
        }
        return new Response(JSON.stringify({ message: "Not found" }), { headers, status: 404 });
      }
      default:
        return new Response(JSON.stringify({ message: "Method not allowed" }), { headers, status: 405 });
    }
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(error) }),
      { headers, status: 500 },
    );
  }
});

// GET /auth/me — returns enriched user with is_admin from public.users
async function handleMe(req: Request, headers: Record<string, string>) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers, status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error } = await supabase.auth.getUser(token);

  if (error || !user) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers, status: 401 });
  }

  // Enrich with public.users data
  const { data: profile } = await supabase
    .from("users")
    .select("id, name, email, is_admin, email_verified_at, created_at")
    .eq("id", user.id)
    .single();

  return new Response(JSON.stringify({ data: profile || user }), { headers, status: 200 });
}

// POST /auth/login — proxy to Supabase Auth and enrich with user data
async function handleLogin(req: Request, headers: Record<string, string>) {
  const body = await req.json();
  const { email, password } = body;

  if (!email || !password) {
    return new Response(
      JSON.stringify({ message: "The email and password fields are required." }),
      { headers, status: 422 },
    );
  }

  // Use Supabase Auth to authenticate
  const authClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    return new Response(JSON.stringify({ message: "Invalid credentials" }), { headers, status: 401 });
  }

  // Enrich with public.users profile
  const { data: profile } = await supabase
    .from("users")
    .select("id, name, email, is_admin, email_verified_at, created_at")
    .eq("id", data.user.id)
    .single();

  return new Response(
    JSON.stringify({
      data: {
        user: profile || data.user,
        token: data.session?.access_token,
      },
    }),
    { headers, status: 200 },
  );
}

// POST /auth/logout — proxy to Supabase Auth
async function handleLogout(req: Request, headers: Record<string, string>) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers, status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");
  const { error } = await supabase.auth.admin.signOut(token);

  if (error) {
    return new Response(JSON.stringify({ message: "Logout failed" }), { headers, status: 500 });
  }

  return new Response(JSON.stringify({ message: "Logged out successfully" }), { headers, status: 200 });
}
