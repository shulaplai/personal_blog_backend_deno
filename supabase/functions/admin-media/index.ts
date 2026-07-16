// ============================================================================
// Supabase Edge Function: admin-media
// Handles: POST /admin/media/upload, DELETE /admin/media/{id}
//
// Business Logic:
// - Accept multipart form data with file upload
// - Validate MIME type and size (max 10MB)
// - Upload to Supabase Storage bucket "media"
// - Insert metadata into media table
// - DELETE: remove from storage + DB
// ============================================================================

import { CORS_HEADERS, corsResponse } from "../_shared/cors.ts";
import { getSupabaseAdmin, requireAdmin } from "../_shared/auth.ts";

const ALLOWED_MIMES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
  "application/pdf",
  "video/mp4",
];

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;

  if (method === "OPTIONS") {
    return corsResponse();
  }

  const { user, error } = await requireAdmin(req);
  if (error) return error;

  try {
    const pathParts = url.pathname.replace(/^\/(admin-media|admin\/media)\/?/, "").split("/");
    const resourceId = pathParts[0] || null;

    switch (method) {
      case "POST":
        return await handleUpload(req, user!);
      case "DELETE":
        return await handleDelete(resourceId);
      default:
        return new Response(JSON.stringify({ message: "Method not allowed" }), { headers: CORS_HEADERS, status: 405 });
    }
  } catch (err) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(err) }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }
});

async function handleUpload(req: Request, user: Record<string, unknown>) {
  const contentType = req.headers.get("content-type") || "";
  if (!contentType.includes("multipart/form-data")) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { file: ["Content-Type must be multipart/form-data"] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const formData = await req.formData();
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { file: ["The file field is required."] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  if (!ALLOWED_MIMES.includes(file.type)) {
    return new Response(
      JSON.stringify({
        message: "Validation failed",
        errors: { file: [`The file must be one of: ${ALLOWED_MIMES.join(", ")}`] },
      }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  if (file.size > MAX_FILE_SIZE) {
    return new Response(
      JSON.stringify({
        message: "Validation failed",
        errors: { file: ["The file must not be larger than 10MB."] },
      }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const uniqueId = crypto.randomUUID();
  const storagePath = `uploads/${year}/${month}/${day}/${uniqueId}-${file.name}`;

  const fileBuffer = await file.arrayBuffer();
  const { error: uploadError } = await getSupabaseAdmin().storage
    .from("media")
    .upload(storagePath, fileBuffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    return new Response(
      JSON.stringify({ message: "Upload failed", error: uploadError.message }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  const { data: urlData } = getSupabaseAdmin().storage.from("media").getPublicUrl(storagePath);

  const { data: media, error: dbError } = await getSupabaseAdmin()
    .from("media")
    .insert({
      user_id: user.id,
      filename: file.name,
      path: urlData.publicUrl,
      mime_type: file.type,
      size: file.size,
      alt_text: formData.get("alt_text")?.toString() || null,
    })
    .select()
    .single();

  if (dbError) {
    await getSupabaseAdmin().storage.from("media").remove([storagePath]);
    return new Response(
      JSON.stringify({ message: "Failed to save media record", error: dbError.message }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(
    JSON.stringify({ message: "Media uploaded successfully", data: media }),
    { headers: CORS_HEADERS, status: 201 },
  );
}

async function handleDelete(resourceId: string | null) {
  if (!resourceId) {
    return new Response(JSON.stringify({ message: "Media ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const { data: media, error: fetchError } = await getSupabaseAdmin()
    .from("media")
    .select("path")
    .eq("id", resourceId)
    .single();

  if (fetchError || !media) {
    return new Response(JSON.stringify({ message: "Media not found" }), { headers: CORS_HEADERS, status: 404 });
  }

  const urlPath = media.path.split("/storage/v1/object/public/media/")[1];
  if (urlPath) {
    await getSupabaseAdmin().storage.from("media").remove([urlPath]);
  }

  const { error: deleteError } = await getSupabaseAdmin()
    .from("media")
    .delete()
    .eq("id", resourceId);

  if (deleteError) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error: deleteError.message }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}
