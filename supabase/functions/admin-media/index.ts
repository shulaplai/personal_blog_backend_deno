// ============================================================================
// Supabase Edge Function: admin-media
// Handles: POST /admin/media/upload, DELETE /admin/media/{id}
//
// Business Logic:
// - Accept multipart form data with file upload
// - Validate MIME type and size (max 10MB, allowed types below)
// - Upload to Supabase Storage bucket "media"
// - Insert metadata into media table
// - DELETE: remove from storage + DB
// ============================================================================

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const PROJECT_URL = Deno.env.get("PROJECT_URL")!;
const PROJECT_SERVICE_ROLE_KEY = Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!;

const supabase = createClient(PROJECT_URL, PROJECT_SERVICE_ROLE_KEY);

// Allowed MIME types (same as Laravel StoreMediaRequest)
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
    const pathParts = url.pathname.replace(/^\/(admin-media|admin\/media)\/?/, "").split("/");
    const resourceId = pathParts[0] || null;

    switch (method) {
      case "POST":
        return await handleUpload(req, user, headers);
      case "DELETE":
        return await handleDelete(resourceId, headers);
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

async function handleUpload(req: Request, user: any, headers: Record<string, string>) {
  // Parse multipart form data
  const contentType = req.headers.get("content-type") || "";
  if (!contentType.includes("multipart/form-data")) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { file: ["Content-Type must be multipart/form-data"] } }),
      { headers, status: 422 },
    );
  }

  const formData = await req.formData();
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { file: ["The file field is required."] } }),
      { headers, status: 422 },
    );
  }

  // Validate MIME type
  if (!ALLOWED_MIMES.includes(file.type)) {
    return new Response(
      JSON.stringify({
        message: "Validation failed",
        errors: { file: [`The file must be one of: ${ALLOWED_MIMES.join(", ")}`] },
      }),
      { headers, status: 422 },
    );
  }

  // Validate file size
  if (file.size > MAX_FILE_SIZE) {
    return new Response(
      JSON.stringify({
        message: "Validation failed",
        errors: { file: ["The file must not be larger than 10MB."] },
      }),
      { headers, status: 422 },
    );
  }

  // Generate unique path: uploads/YYYY/MM/DD/uuid-filename
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const uniqueId = crypto.randomUUID();
  const storagePath = `uploads/${year}/${month}/${day}/${uniqueId}-${file.name}`;

  // Upload to Supabase Storage
  const fileBuffer = await file.arrayBuffer();
  const { error: uploadError } = await supabase.storage
    .from("media")
    .upload(storagePath, fileBuffer, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    return new Response(
      JSON.stringify({ message: "Upload failed", error: uploadError.message }),
      { headers, status: 500 },
    );
  }

  // Get public URL
  const { data: urlData } = supabase.storage.from("media").getPublicUrl(storagePath);

  // Insert media record
  const { data: media, error: dbError } = await supabase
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
    // Cleanup storage file on DB error
    await supabase.storage.from("media").remove([storagePath]);
    return new Response(
      JSON.stringify({ message: "Failed to save media record", error: dbError.message }),
      { headers, status: 500 },
    );
  }

  return new Response(
    JSON.stringify({ message: "Media uploaded successfully", data: media }),
    { headers, status: 201 },
  );
}

async function handleDelete(resourceId: string | null, headers: Record<string, string>) {
  if (!resourceId) {
    return new Response(JSON.stringify({ message: "Media ID is required" }), { headers, status: 400 });
  }

  // Get media record to find the storage path
  const { data: media, error: fetchError } = await supabase
    .from("media")
    .select("path")
    .eq("id", resourceId)
    .single();

  if (fetchError || !media) {
    return new Response(JSON.stringify({ message: "Media not found" }), { headers, status: 404 });
  }

  // Extract storage path from the public URL
  // Public URL format: https://xxx.supabase.co/storage/v1/object/public/media/uploads/...
  const urlPath = media.path.split("/storage/v1/object/public/media/")[1];
  if (urlPath) {
    await supabase.storage.from("media").remove([urlPath]);
  }

  // Delete DB record
  const { error: deleteError } = await supabase.from("media").delete().eq("id", resourceId);

  if (deleteError) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error: deleteError.message }),
      { headers, status: 500 },
    );
  }

  return new Response(null, { headers, status: 204 });
}
