// Supabase Edge Function: admin-settings
// Handles: PUT /admin/settings
//
// Business Logic:
// - Accept { settings: [{ key, value }, ...] }
// - Bulk upsert: INSERT ... ON CONFLICT (key) DO UPDATE

import { CORS_HEADERS } from "../_shared/cors.ts";
import { getSupabaseAdmin } from "../_shared/auth.ts";
import { methodNotAllowed, validationFailed } from "../_shared/errors.ts";
import { settingsUpdateSchema, formatZodErrors } from "../_shared/validation.ts";
import { withAdmin } from "../_shared/middleware.ts";

Deno.serve(withAdmin(async (req: Request) => {
  if (req.method !== "PUT") {
    return methodNotAllowed();
  }

  const body = await req.json();
  const parsed = settingsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const { settings } = parsed.data;
  const errors: string[] = [];

  for (const setting of settings) {
    const { error: upsertError } = await getSupabaseAdmin()
      .from("site_settings")
      .upsert(
        {
          key: setting.key,
          value: setting.value ?? "",
          type: setting.type,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" },
      );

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
    JSON.stringify({ message: "Settings updated successfully", data: updatedSettings }),
    { headers: CORS_HEADERS, status: 200 },
  );
}));
