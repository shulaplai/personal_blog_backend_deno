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

import { CORS_HEADERS, corsResponse } from "../_shared/cors.ts";
import { getSupabaseAdmin, requireAdmin } from "../_shared/auth.ts";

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

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;

  if (method === "OPTIONS") {
    return corsResponse();
  }

  const { user, error } = await requireAdmin(req);
  if (error) return error;

  try {
    const pathParts = url.pathname.replace(/^\/(admin-posts|admin\/posts)\/?/, "").split("/");
    const resourceId = pathParts[0] || null;

    switch (method) {
      case "POST":
        return await handleCreate(req, user!, resourceId);
      case "PUT":
        return await handleUpdate(req, resourceId);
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

async function handleCreate(req: Request, user: Record<string, unknown>, _resourceId: string | null) {
  const body = await req.json();
  const slug = body.slug || slugify(body.title || "");

  const { data: existing } = await getSupabaseAdmin()
    .from("posts")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { slug: ["The slug has already been taken."] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const published_at = body.status === "published" && !body.published_at
    ? new Date().toISOString()
    : body.published_at || null;

  const { data: post, error: insertError } = await getSupabaseAdmin()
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

  if (insertError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [insertError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  if (Array.isArray(body.tags)) {
    await syncPostTags(post.id, body.tags);
  }

  const { data: fullPost } = await getSupabaseAdmin()
    .from("post_detail_view")
    .select("*")
    .eq("id", post.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Post created successfully", data: fullPost }),
    { headers: CORS_HEADERS, status: 201 },
  );
}

async function handleUpdate(req: Request, resourceId: string | null) {
  if (!resourceId) {
    return new Response(JSON.stringify({ message: "Post ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const body = await req.json();
  let slug: string | undefined;

  if (!body.slug && body.title) {
    slug = slugify(body.title);

    const { data: existing } = await getSupabaseAdmin()
      .from("posts")
      .select("id")
      .eq("slug", slug)
      .is("deleted_at", null)
      .neq("id", resourceId)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ message: "Validation failed", errors: { slug: ["The slug has already been taken."] } }),
        { headers: CORS_HEADERS, status: 422 },
      );
    }
  }

  const { data: currentPost } = await getSupabaseAdmin()
    .from("posts")
    .select("status")
    .eq("id", resourceId)
    .single();

  let published_at: string | null | undefined;
  if (body.status === "published" && currentPost?.status !== "published") {
    published_at = new Date().toISOString();
  } else if (body.published_at !== undefined) {
    published_at = body.published_at;
  }

  const updateData: Record<string, unknown> = {};
  if (body.category_id !== undefined) updateData.category_id = body.category_id;
  if (body.title !== undefined) updateData.title = body.title;
  if (slug !== undefined) updateData.slug = slug;
  if (body.excerpt !== undefined) updateData.excerpt = body.excerpt;
  if (body.content !== undefined) updateData.content = body.content;
  if (body.cover_image !== undefined) updateData.cover_image = body.cover_image;
  if (body.status !== undefined) updateData.status = body.status;
  if (body.is_featured !== undefined) updateData.is_featured = body.is_featured;
  if (published_at !== undefined) updateData.published_at = published_at;

  const { error: updateError } = await getSupabaseAdmin()
    .from("posts")
    .update(updateData)
    .eq("id", resourceId);

  if (updateError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [updateError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  if (Array.isArray(body.tags)) {
    await syncPostTags(resourceId, body.tags);
  }

  const { data: fullPost } = await getSupabaseAdmin()
    .from("post_detail_view")
    .select("*")
    .eq("id", resourceId)
    .single();

  return new Response(
    JSON.stringify({ message: "Post updated successfully", data: fullPost }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

async function handleDelete(resourceId: string | null) {
  if (!resourceId) {
    return new Response(JSON.stringify({ message: "Post ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const { error } = await getSupabaseAdmin()
    .from("posts")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", resourceId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error: error.message }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}

async function syncPostTags(postId: string | number, tagIds: number[]) {
  await getSupabaseAdmin().from("post_tag").delete().eq("post_id", postId);
  if (tagIds.length > 0) {
    const rows = tagIds.map((tagId) => ({ post_id: postId, tag_id: tagId }));
    await getSupabaseAdmin().from("post_tag").insert(rows);
  }
}
