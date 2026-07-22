// Supabase Edge Function: admin-media
// Handles: POST /admin/media/upload, DELETE /admin/media/{id}
//
// Business Logic:
// - Accept multipart form data with file upload
// - Validate MIME type and size (max 10MB)
// - Upload to Supabase Storage bucket "media"
// - Insert metadata into media table
// - DELETE: remove from storage + DB

import { CORS_HEADERS } from "../_shared/cors.ts";
import { getSupabaseAdmin } from "../_shared/auth.ts";
import {
  badRequest,
  notFound,
  methodNotAllowed,
  validationFailed,
} from "../_shared/errors.ts";
import { withAdmin } from "../_shared/middleware.ts";

const MEDIA_BUCKET = "media";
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

function parseRoute(req: Request): { resourceId: string | null } {
  const parts = new URL(req.url).pathname
    .replace(/^\/(admin-media|admin\/media)\/?/, "")
    .split("/");
  return { resourceId: parts[0] || null };
}

/** Extract the storage object path from a Supabase public URL. */
function extractStoragePath(publicUrl: string): string | null {
  try {
    const url = new URL(publicUrl);
    const parts = url.pathname.split("/storage/v1/object/public/media/");
    return parts[1] ? decodeURIComponent(parts[1]) : null;
  } catch {
    return null;
  }
}

Deno.serve(withAdmin(async (req: Request, user: Record<string, unknown>) => {
  const { method, resourceId } = { ...parseRoute(req), method: req.method };

  switch (method) {
    case "POST":
      return handleUpload(req, user);
    case "DELETE":
      return handleDelete(resourceId);
    default:
      return methodNotAllowed();
  }
}));

async function handleUpload(req: Request, user: Record<string, unknown>) {
  const contentType = req.headers.get("content-type") ?? "";
  if (!contentType.includes("multipart/form-data")) {
    return validationFailed({
      file: ["Content-Type must be multipart/form-data"],
    });
  }

  const formData = await req.formData();
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return validationFailed({ file: ["The file field is required."] });
  }

  if (!ALLOWED_MIMES.includes(file.type)) {
    return validationFailed({
      file: [`The file must be one of: ${ALLOWED_MIMES.join(", ")}`],
    });
  }

  if (file.size > MAX_FILE_SIZE) {
    return validationFailed({
      file: ["The file must not be larger than 10MB."],
    });
  }

  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  const uniqueId = crypto.randomUUID();
  const storagePath = `uploads/${year}/${month}/${day}/${uniqueId}-${file.name}`;

  const fileBuffer = await file.arrayBuffer();
  const { error: uploadError } = await getSupabaseAdmin()
    .storage
    .from(MEDIA_BUCKET)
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

  const { data: urlData } = getSupabaseAdmin()
    .storage
    .from(MEDIA_BUCKET)
    .getPublicUrl(storagePath);

  const { data: media, error: dbError } = await getSupabaseAdmin()
    .from("media")
    .insert({
      user_id: user.id,
      filename: file.name,
      path: urlData.publicUrl,
      mime_type: file.type,
      size: file.size,
      alt_text: formData.get("alt_text")?.toString() ?? null,
    })
    .select()
    .single();

  if (dbError) {
    // Cleanup: remove uploaded file if DB insert fails
    await getSupabaseAdmin().storage.from(MEDIA_BUCKET).remove([storagePath]);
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
    return badRequest("Media ID is required");
  }

  const { data: media, error: fetchError } = await getSupabaseAdmin()
    .from("media")
    .select("path")
    .eq("id", resourceId)
    .single();

  if (fetchError || !media) {
    return notFound("Media not found");
  }

  const storagePath = extractStoragePath(media.path);
  if (storagePath) {
    await getSupabaseAdmin().storage.from(MEDIA_BUCKET).remove([storagePath]);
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
