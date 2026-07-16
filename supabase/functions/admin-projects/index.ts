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

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const PROJECT_URL = Deno.env.get("PROJECT_URL")!;
const PROJECT_SERVICE_ROLE_KEY = Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!;

const supabase = createClient(PROJECT_URL, PROJECT_SERVICE_ROLE_KEY);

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
    const pathParts = url.pathname.replace(/^\/(admin-projects|admin\/projects)\/?/, "").split("/");
    const resourceId = pathParts[0] || null;

    switch (method) {
      case "POST":
        return await handleCreate(req, user, headers);
      case "PUT":
        return await handleUpdate(req, user, resourceId, headers);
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

async function handleCreate(req: Request, user: any, headers: Record<string, string>) {
  const body = await req.json();
  const slug = body.slug || slugify(body.title || "");

  // Check slug uniqueness
  const { data: existing } = await supabase
    .from("projects")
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

  const { data: project, error } = await supabase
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

  if (error) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [error.message] } }),
      { headers, status: 422 },
    );
  }

  // Sync technologies
  if (Array.isArray(body.technologies)) {
    await syncProjectTechnologies(project.id, body.technologies);
  }

  const { data: fullProject } = await supabase
    .from("project_detail_view")
    .select("*")
    .eq("id", project.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Project created successfully", data: fullProject }),
    { headers, status: 201 },
  );
}

async function handleUpdate(req: Request, user: any, resourceId: string | null, headers: Record<string, string>) {
  if (!resourceId) {
    return new Response(JSON.stringify({ message: "Project ID is required" }), { headers, status: 400 });
  }

  const body = await req.json();
  let slug: string | undefined;

  if (!body.slug && body.title) {
    slug = slugify(body.title);
    const { data: existing } = await supabase
      .from("projects")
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

  const updateData: Record<string, any> = {};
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

  const { error } = await supabase.from("projects").update(updateData).eq("id", resourceId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [error.message] } }),
      { headers, status: 422 },
    );
  }

  if (Array.isArray(body.technologies)) {
    await syncProjectTechnologies(resourceId, body.technologies);
  }

  const { data: fullProject } = await supabase
    .from("project_detail_view")
    .select("*")
    .eq("id", resourceId)
    .single();

  return new Response(
    JSON.stringify({ message: "Project updated successfully", data: fullProject }),
    { headers, status: 200 },
  );
}

async function handleDelete(resourceId: string | null, headers: Record<string, string>) {
  if (!resourceId) {
    return new Response(JSON.stringify({ message: "Project ID is required" }), { headers, status: 400 });
  }

  const { error } = await supabase
    .from("projects")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", resourceId);

  if (error) {
    return new Response(JSON.stringify({ message: "Delete failed", error: error.message }), { headers, status: 500 });
  }

  return new Response(null, { headers, status: 204 });
}

async function syncProjectTechnologies(projectId: string, techIds: number[]) {
  await supabase.from("project_technology").delete().eq("project_id", projectId);
  if (techIds.length > 0) {
    const rows = techIds.map((techId) => ({ project_id: projectId, technology_id: techId }));
    await supabase.from("project_technology").insert(rows);
  }
}
