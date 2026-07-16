// ============================================================================
// Supabase Edge Function: admin-projects
// Handles: POST/PUT/DELETE /admin/projects
//
// Business Logic:
// - Slug auto-generation from title
// - Technology pivot table sync (project_technology)
// - Set user_id from auth.uid()
// - Soft delete via UPDATE SET deleted_at = NOW()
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
    const pathParts = url.pathname.replace(/^\/(admin-projects|admin\/projects)\/?/, "").split("/");
    const resourceId = pathParts[0] || null;

    switch (method) {
      case "POST":
        return await handleCreate(req, user!);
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

async function handleCreate(req: Request, user: Record<string, unknown>) {
  const body = await req.json();
  const slug = body.slug || slugify(body.title || "");

  const { data: existing } = await getSupabaseAdmin()
    .from("projects")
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

  const { data: project, error: insertError } = await getSupabaseAdmin()
    .from("projects")
    .insert({
      user_id: user.id,
      title: body.title,
      slug,
      short_description: body.short_description || null,
      content: body.content || null,
      cover_image: body.cover_image || null,
      project_url: body.project_url || null,
      github_url: body.github_url || null,
      status: body.status || "draft",
      is_featured: body.is_featured || false,
      sort_order: body.sort_order || 0,
      completed_at: body.completed_at || null,
    })
    .select()
    .single();

  if (insertError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [insertError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  if (Array.isArray(body.technologies)) {
    await syncProjectTechnologies(project.id, body.technologies);
  }

  const { data: fullProject } = await getSupabaseAdmin()
    .from("project_detail_view")
    .select("*")
    .eq("id", project.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Project created successfully", data: fullProject }),
    { headers: CORS_HEADERS, status: 201 },
  );
}

async function handleUpdate(req: Request, resourceId: string | null) {
  if (!resourceId) {
    return new Response(JSON.stringify({ message: "Project ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const body = await req.json();
  let slug: string | undefined;

  if (!body.slug && body.title) {
    slug = slugify(body.title);
    const { data: existing } = await getSupabaseAdmin()
      .from("projects")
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

  const updateData: Record<string, unknown> = {};
  if (body.title !== undefined) updateData.title = body.title;
  if (slug !== undefined) updateData.slug = slug;
  if (body.short_description !== undefined) updateData.short_description = body.short_description;
  if (body.content !== undefined) updateData.content = body.content;
  if (body.cover_image !== undefined) updateData.cover_image = body.cover_image;
  if (body.project_url !== undefined) updateData.project_url = body.project_url;
  if (body.github_url !== undefined) updateData.github_url = body.github_url;
  if (body.status !== undefined) updateData.status = body.status;
  if (body.is_featured !== undefined) updateData.is_featured = body.is_featured;
  if (body.sort_order !== undefined) updateData.sort_order = body.sort_order;
  if (body.completed_at !== undefined) updateData.completed_at = body.completed_at;

  const { error: updateError } = await getSupabaseAdmin()
    .from("projects")
    .update(updateData)
    .eq("id", resourceId);

  if (updateError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [updateError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  if (Array.isArray(body.technologies)) {
    await syncProjectTechnologies(resourceId, body.technologies);
  }

  const { data: fullProject } = await getSupabaseAdmin()
    .from("project_detail_view")
    .select("*")
    .eq("id", resourceId)
    .single();

  return new Response(
    JSON.stringify({ message: "Project updated successfully", data: fullProject }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

async function handleDelete(resourceId: string | null) {
  if (!resourceId) {
    return new Response(JSON.stringify({ message: "Project ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const { error } = await getSupabaseAdmin()
    .from("projects")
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

async function syncProjectTechnologies(projectId: string | number, techIds: number[]) {
  await getSupabaseAdmin().from("project_technology").delete().eq("project_id", projectId);
  if (techIds.length > 0) {
    const rows = techIds.map((techId) => ({ project_id: projectId, technology_id: techId }));
    await getSupabaseAdmin().from("project_technology").insert(rows);
  }
}
