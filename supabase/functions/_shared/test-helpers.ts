// Test helpers for integration tests.
// Requires: supabase start (local Supabase stack)

import { createClient, SupabaseClient } from "@supabase/supabase-js";

const TEST_URL = Deno.env.get("SUPABASE_URL") ?? "http://127.0.0.1:54321";
const TEST_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const TEST_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

let _anonClient: SupabaseClient | null = null;
let _adminClient: SupabaseClient | null = null;

export function getAnonClient(): SupabaseClient {
  if (!_anonClient) {
    _anonClient = createClient(TEST_URL, TEST_ANON_KEY);
  }
  return _anonClient;
}

export function getAdminClient(): SupabaseClient {
  if (!_adminClient) {
    _adminClient = createClient(TEST_URL, TEST_SERVICE_ROLE_KEY);
  }
  return _adminClient;
}

/**
 * Create a test admin user via Supabase Auth + mark is_admin in public.users.
 * Returns email, password, and a valid JWT token.
 */
export async function createTestAdmin(): Promise<{
  email: string;
  password: string;
  token: string;
}> {
  const email = `test-admin-${crypto.randomUUID()}@example.com`;
  const password = "test-password-123";

  const { data, error } = await getAdminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (error || !data.user) {
    throw new Error(`Failed to create test user: ${error?.message}`);
  }

  // Mark as admin
  await getAdminClient()
    .from("users")
    .update({ is_admin: true, name: "Test Admin" })
    .eq("id", data.user.id);

  // Sign in to get JWT
  const { data: signInData } = await getAnonClient()
    .auth.signInWithPassword({ email, password });

  if (!signInData.session?.access_token) {
    throw new Error("Failed to sign in test admin");
  }

  return {
    email,
    password,
    token: signInData.session.access_token,
  };
}

/**
 * Fetch a response from a local edge function with auth headers.
 */
export async function fetchFunction(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<Response> {
  const { token, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!headers.has("Content-Type") && fetchOptions.method !== "GET") {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`${TEST_URL}/functions/v1${path}`, {
    ...fetchOptions,
    headers,
  });
}
