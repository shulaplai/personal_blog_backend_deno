// Supabase Edge Function: admin-projects
// Handles: POST/PUT/DELETE /admin/projects
//
// Business Logic:
// - Slug auto-generation from title
// - Technology pivot table sync (project_technology)
// - Set user_id from auth.uid()
// - Soft delete via UPDATE SET deleted_at = NOW()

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
  projectCreateSchema,
  projectUpdateSchema,
  formatZodErrors,
} from "../_shared/validation.ts";
import { checkSlugUnique, softDelete, syncPivot } from "../_shared/db.ts";
import { withAdmin } from "../_shared/middleware.ts";

function parseRoute(req: Request): { resourceId: string | null } {
  const parts = new URL(req.url).pathname
    .replace(/^\/(admin-projects|admin\/projects)\/?/, "")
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
}));

async function handleCreate(req: Request, user: Record<string, unknown>) {
  const body = await req.json();
  const parsed = projectCreateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  const slug = data.slug || slugify(data.title);

  if (!(await checkSlugUnique("projects", slug))) {
    return conflict("A project with this slug already exists.");
  }

  const { data: project, error: insertError } = await getSupabaseAdmin()
    .from("projects")
    .insert({
      user_id: user.id,
      title: data.title,
      slug,
      short_description: data.short_description ?? null,
      content: data.content ?? null,
      cover_image: data.cover_image ?? null,
      project_url: data.project_url ?? null,
      github_url: data.github_url ?? null,
      status: data.status,
      is_featured: data.is_featured,
      sort_order: data.sort_order,
      completed_at: data.completed_at ?? null,
    })
    .select()
    .single();

  if (insertError) {
    return validationFailed({ db: [insertError.message] });
  }

  if (data.technologies && data.technologies.length > 0) {
    await syncPivot("project_technology", "project_id", project.id, "technology_id", data.technologies);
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
    return badRequest("Project ID is required");
  }

  const body = await req.json();
  const parsed = projectUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  let slug: string | undefined;

  if (!data.slug && data.title) {
    slug = slugify(data.title);
    if (!(await checkSlugUnique("projects", slug, resourceId))) {
      return conflict("A project with this slug already exists.");
    }
  }

  const { data: current } = await getSupabaseAdmin()
    .from("projects")
    .select("id")
    .eq("id", resourceId)
    .is("deleted_at", null)
    .single();

  if (!current) {
    return notFound("Project not found");
  }

  const updateData: Record<string, unknown> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (slug !== undefined) updateData.slug = slug;
  if (data.short_description !== undefined) updateData.short_description = data.short_description;
  if (data.content !== undefined) updateData.content = data.content;
  if (data.cover_image !== undefined) updateData.cover_image = data.cover_image;
  if (data.project_url !== undefined) updateData.project_url = data.project_url;
  if (data.github_url !== undefined) updateData.github_url = data.github_url;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.is_featured !== undefined) updateData.is_featured = data.is_featured;
  if (data.sort_order !== undefined) updateData.sort_order = data.sort_order;
  if (data.completed_at !== undefined) updateData.completed_at = data.completed_at;

  const { error: updateError } = await getSupabaseAdmin()
    .from("projects")
    .update(updateData)
    .eq("id", resourceId);

  if (updateError) {
    return validationFailed({ db: [updateError.message] });
  }

  if (data.technologies) {
    await syncPivot("project_technology", "project_id", resourceId, "technology_id", data.technologies);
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
    return badRequest("Project ID is required");
  }

  const { error } = await softDelete("projects", resourceId);
  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}
