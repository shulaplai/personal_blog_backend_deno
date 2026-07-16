// ============================================================================
// Supabase Edge Function: admin-settings
// Handles: PUT /admin/settings
//
// Business Logic:
// - Accept { settings: [{ key, value }, ...] }
// - Bulk upsert: INSERT ... ON CONFLICT (key) DO UPDATE
// ============================================================================

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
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

  // Only PUT is supported
  if (method !== "PUT") {
    return new Response(JSON.stringify({ message: "Method not allowed" }), { headers, status: 405 });
  }

  // Authenticate
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers, status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);

  if (authError || !user) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers, status: 401 });
  }

  // Check admin
  const { data: profile } = await supabase.from("users").select("is_admin").eq("id", user.id).single();
  if (!profile?.is_admin) {
    return new Response(JSON.stringify({ message: "Forbidden." }), { headers, status: 403 });
  }

  try {
    const body = await req.json();
    const settings = body.settings;

    if (!Array.isArray(settings)) {
      return new Response(
        JSON.stringify({ message: "Validation failed", errors: { settings: ["The settings field must be an array."] } }),
        { headers, status: 422 },
      );
    }

    // Bulk upsert each setting
    const errors: string[] = [];
    for (const setting of settings) {
      if (!setting.key) {
        errors.push("Each setting must have a 'key' field");
        continue;
      }

      const { error } = await supabase
        .from("site_settings")
        .upsert({
          key: setting.key,
          value: setting.value ?? "",
          type: setting.type || "string",
          updated_at: new Date().toISOString(),
        }, { onConflict: "key" });

      if (error) {
        errors.push(`Failed to update '${setting.key}': ${error.message}`);
      }
    }

    if (errors.length > 0) {
      return new Response(
        JSON.stringify({ message: "Some settings failed to update", errors }),
        { headers, status: 422 },
      );
    }

    // Return updated settings
    const { data: updatedSettings } = await supabase
      .from("site_settings")
      .select("*")
      .order("key");

    return new Response(
      JSON.stringify({
        message: "Settings updated successfully",
        data: updatedSettings,
      }),
      { headers, status: 200 },
    );
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(error) }),
      { headers, status: 500 },
    );
  }
});
