// ============================================================================
// Supabase Edge Function: admin-settings
// Handles: PUT /admin/settings
//
// Business Logic:
// - Accept { settings: [{ key, value }, ...] }
// - Bulk upsert: INSERT ... ON CONFLICT (key) DO UPDATE
// ============================================================================

import { CORS_HEADERS, corsResponse } from "../_shared/cors.ts";
import { getSupabaseAdmin, requireAdmin } from "../_shared/auth.ts";

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;

  if (method === "OPTIONS") {
    return corsResponse();
  }

  if (method !== "PUT") {
    return new Response(JSON.stringify({ message: "Method not allowed" }), { headers: CORS_HEADERS, status: 405 });
  }

  const { user, error } = await requireAdmin(req);
  if (error) return error;

  try {
    const body = await req.json();
    const settings = body.settings;

    if (!Array.isArray(settings)) {
      return new Response(
        JSON.stringify({ message: "Validation failed", errors: { settings: ["The settings field must be an array."] } }),
        { headers: CORS_HEADERS, status: 422 },
      );
    }

    const errors: string[] = [];
    for (const setting of settings) {
      if (!setting.key) {
        errors.push("Each setting must have a 'key' field");
        continue;
      }

      const { error: upsertError } = await getSupabaseAdmin()
        .from("site_settings")
        .upsert({
          key: setting.key,
          value: setting.value ?? "",
          type: setting.type || "string",
          updated_at: new Date().toISOString(),
        }, { onConflict: "key" });

      if (upsertError) {
        errors.push(`Failed to update '${setting.key}': ${upsertError.message}`);
      }
    }

    if (errors.length > 0) {
      return new Response(
        JSON.stringify({ message: "Some settings failed to update", errors }),
        { headers: CORS_HEADERS, status: 422 },
      );
    }

    const { data: updatedSettings } = await getSupabaseAdmin()
      .from("site_settings")
      .select("*")
      .order("key");

    return new Response(
      JSON.stringify({
        message: "Settings updated successfully",
        data: updatedSettings,
      }),
      { headers: CORS_HEADERS, status: 200 },
    );
  } catch (err) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(err) }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }
});
