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

import { CORS_HEADERS } from "../_shared/cors.ts";
import { getSupabaseAdmin } from "../_shared/auth.ts";
import { slugify } from "../_shared/slug.ts";
import {
  badRequest,
  notFound,
  methodNotAllowed,
  validationFailed,
  conflict,
} from "../_shared/errors.ts";
import {
  postCreateSchema,
  postUpdateSchema,
  formatZodErrors,
} from "../_shared/validation.ts";
import { checkSlugUnique, softDelete, syncPivot } from "../_shared/db.ts";
import { withAdmin } from "../_shared/middleware.ts";

function parseRoute(req: Request): { resourceId: string | null } {
  const parts = new URL(req.url).pathname
    .replace(/^\/(admin-posts|admin\/posts)\/?/, "")
    .split("/");
  return { resourceId: parts[0] || null };
}

Deno.serve(withAdmin(async (req: Request, user: Record<string, unknown>) => {
  const { method, resourceId } = { ...parseRoute(req), method: req.method };

  switch (method) {
    case "POST":
      return handleCreate(req, user);
    case "PUT":
      return handleUpdate(req, resourceId);
    case "DELETE":
      return handleDelete(resourceId);
    default:
      return methodNotAllowed();
  }
}));

async function handleCreate(req: Request, user: Record<string, unknown>) {
  const body = await req.json();
  const parsed = postCreateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  const slug = data.slug || slugify(data.title);

  if (!(await checkSlugUnique("posts", slug))) {
    return conflict("A post with this slug already exists.");
  }

  const published_at =
    data.status === "published" && !data.published_at
      ? new Date().toISOString()
      : data.published_at ?? null;

  const { data: post, error: insertError } = await getSupabaseAdmin()
    .from("posts")
    .insert({
      user_id: user.id,
      category_id: data.category_id ?? null,
      title: data.title,
      slug,
      excerpt: data.excerpt ?? null,
      content: data.content,
      cover_image: data.cover_image ?? null,
      status: data.status,
      is_featured: data.is_featured,
      published_at,
    })
    .select()
    .single();

  if (insertError) {
    return validationFailed({ db: [insertError.message] });
  }

  if (data.tags && data.tags.length > 0) {
    await syncPivot("post_tag", "post_id", post.id, "tag_id", data.tags);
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
    return badRequest("Post ID is required");
  }

  const body = await req.json();
  const parsed = postUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  let slug: string | undefined;

  if (!data.slug && data.title) {
    slug = slugify(data.title);
    if (!(await checkSlugUnique("posts", slug, resourceId))) {
      return conflict("A post with this slug already exists.");
    }
  }

  const { data: currentPost } = await getSupabaseAdmin()
    .from("posts")
    .select("status")
    .eq("id", resourceId)
    .is("deleted_at", null)
    .single();

  if (!currentPost) {
    return notFound("Post not found");
  }

  let published_at: string | null | undefined;
  if (data.status === "published" && currentPost.status !== "published") {
    published_at = new Date().toISOString();
  } else if (data.published_at !== undefined) {
    published_at = data.published_at;
  }

  const updateData: Record<string, unknown> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (slug !== undefined) updateData.slug = slug;
  if (data.category_id !== undefined) updateData.category_id = data.category_id;
  if (data.excerpt !== undefined) updateData.excerpt = data.excerpt;
  if (data.content !== undefined) updateData.content = data.content;
  if (data.cover_image !== undefined) updateData.cover_image = data.cover_image;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.is_featured !== undefined) updateData.is_featured = data.is_featured;
  if (published_at !== undefined) updateData.published_at = published_at;

  const { error: updateError } = await getSupabaseAdmin()
    .from("posts")
    .update(updateData)
    .eq("id", resourceId);

  if (updateError) {
    return validationFailed({ db: [updateError.message] });
  }

  if (data.tags) {
    await syncPivot("post_tag", "post_id", resourceId, "tag_id", data.tags);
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
    return badRequest("Post ID is required");
  }

  const { error } = await softDelete("posts", resourceId);
  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}
