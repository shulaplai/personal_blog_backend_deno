// ============================================================================
// Supabase Edge Function: admin-posts
// Handles: POST/PUT/DELETE /admin/posts
//
// Business Logic:
// - Slug auto-generation from title (when slug is null/empty)
// - Tag pivot table sync (post_tag)
// - Set user_id from auth.uid()
// - Set published_at on status transition to 'published'
// - Soft delete via UPDATE SET deleted_at = NOW()
//
// GET /admin/posts and GET /admin/posts/{id} are handled by PostgREST views.
// ============================================================================

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const PROJECT_URL = Deno.env.get("PROJECT_URL")!;
const PROJECT_SERVICE_ROLE_KEY = Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!;

const supabase = createClient(PROJECT_URL, PROJECT_SERVICE_ROLE_KEY);

// Simple slugify function — replaces Laravel's Str::slug()
function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;

  // CORS headers
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  };

  if (method === "OPTIONS") {
    return new Response(null, { headers, status: 204 });
  }

  // Authenticate via Supabase JWT
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(
      JSON.stringify({ message: "Unauthenticated" }),
      { headers, status: 401 },
    );
  }

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);

  if (authError || !user) {
    return new Response(
      JSON.stringify({ message: "Unauthenticated" }),
      { headers, status: 401 },
    );
  }

  // Check admin
  const { data: profile } = await supabase
    .from("users")
    .select("is_admin")
    .eq("id", user.id)
    .single();

  if (!profile?.is_admin) {
    return new Response(
      JSON.stringify({ message: "Forbidden." }),
      { headers, status: 403 },
    );
  }

  try {
    // Extract resource ID from URL path
    // Path format: /admin-posts or /admin-posts/{id} (edge runtime includes the
    // function name in pathname; also accept the legacy /admin/posts form)
    const pathParts = url.pathname.replace(/^\/(admin-posts|admin\/posts)\/?/, "").split("/");
    const resourceId = pathParts[0] || null;

    switch (method) {
      case "POST":
        return await handleCreate(req, user, headers);
      case "PUT":
        return await handleUpdate(req, user, resourceId, headers);
      case "DELETE":
        return await handleDelete(resourceId, headers);
      default:
        return new Response(
          JSON.stringify({ message: "Method not allowed" }),
          { headers, status: 405 },
        );
    }
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(error) }),
      { headers, status: 500 },
    );
  }
});

async function handleCreate(req: Request, user: any, headers: Record<string, string>) {
  const body = await req.json();

  // Generate slug from title if not provided
  const slug = body.slug || slugify(body.title || "");

  // Check slug uniqueness
  const { data: existing } = await supabase
    .from("posts")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { slug: ["The slug has already been taken."] } }),
      { headers, status: 422 },
    );
  }

  // Set published_at if publishing
  const published_at = body.status === "published" && !body.published_at
    ? new Date().toISOString()
    : body.published_at || null;

  // Insert post
  const { data: post, error } = await supabase
    .from("posts")
    .insert({
      user_id: user.id,
      category_id: body.category_id || null,
      title: body.title,
      slug,
      excerpt: body.excerpt || null,
      content: body.content || "",
      cover_image: body.cover_image || null,
      status: body.status || "draft",
      is_featured: body.is_featured || false,
      published_at,
    })
    .select()
    .single();

  if (error) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [error.message] } }),
      { headers, status: 422 },
    );
  }

  // Sync tags (pivot table)
  if (Array.isArray(body.tags)) {
    await syncPostTags(post.id, body.tags);
  }

  // Reload post with relationships
  const { data: fullPost } = await supabase
    .from("post_detail_view")
    .select("*")
    .eq("id", post.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Post created successfully", data: fullPost }),
    { headers, status: 201 },
  );
}

async function handleUpdate(req: Request, user: any, resourceId: string | null, headers: Record<string, string>) {
  if (!resourceId) {
    return new Response(
      JSON.stringify({ message: "Post ID is required" }),
      { headers, status: 400 },
    );
  }

  const body = await req.json();

  // Generate slug from title if title changed and slug not provided
  let slug: string | undefined;
  if (!body.slug && body.title) {
    slug = slugify(body.title);

    // Check slug uniqueness (excluding current post)
    const { data: existing } = await supabase
      .from("posts")
      .select("id")
      .eq("slug", slug)
      .is("deleted_at", null)
      .neq("id", resourceId)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ message: "Validation failed", errors: { slug: ["The slug has already been taken."] } }),
        { headers, status: 422 },
      );
    }
  }

  // Check current status for published_at logic
  const { data: currentPost } = await supabase
    .from("posts")
    .select("status")
    .eq("id", resourceId)
    .single();

  // Set published_at if transitioning from non-published to published
  let published_at: string | null | undefined;
  if (body.status === "published" && currentPost?.status !== "published") {
    published_at = new Date().toISOString();
  } else if (body.published_at !== undefined) {
    published_at = body.published_at;
  }

  // Build update data
  const updateData: Record<string, any> = {};
  if (body.category_id !== undefined) updateData.category_id = body.category_id;
  if (body.title !== undefined) updateData.title = body.title;
  if (slug !== undefined) updateData.slug = slug;
  if (body.excerpt !== undefined) updateData.excerpt = body.excerpt;
  if (body.content !== undefined) updateData.content = body.content;
  if (body.cover_image !== undefined) updateData.cover_image = body.cover_image;
  if (body.status !== undefined) updateData.status = body.status;
  if (body.is_featured !== undefined) updateData.is_featured = body.is_featured;
  if (published_at !== undefined) updateData.published_at = published_at;

  const { error } = await supabase
    .from("posts")
    .update(updateData)
    .eq("id", resourceId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [error.message] } }),
      { headers, status: 422 },
    );
  }

  // Sync tags if provided
  if (Array.isArray(body.tags)) {
    await syncPostTags(resourceId, body.tags);
  }

  // Return updated post
  const { data: fullPost } = await supabase
    .from("post_detail_view")
    .select("*")
    .eq("id", resourceId)
    .single();

  return new Response(
    JSON.stringify({ message: "Post updated successfully", data: fullPost }),
    { headers, status: 200 },
  );
}

async function handleDelete(resourceId: string | null, headers: Record<string, string>) {
  if (!resourceId) {
    return new Response(
      JSON.stringify({ message: "Post ID is required" }),
      { headers, status: 400 },
    );
  }

  // Soft delete
  const { error } = await supabase
    .from("posts")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", resourceId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error: error.message }),
      { headers, status: 500 },
    );
  }

  return new Response(null, { headers, status: 204 });
}

// Helper: sync post_tags pivot table
async function syncPostTags(postId: string, tagIds: number[]) {
  // Remove existing tags
  await supabase.from("post_tag").delete().eq("post_id", postId);

  // Insert new tags
  if (tagIds.length > 0) {
    const rows = tagIds.map((tagId) => ({ post_id: postId, tag_id: tagId }));
    await supabase.from("post_tag").insert(rows);
  }
}
