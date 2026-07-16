# Finish Supabase Migration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Finish the ~80% complete Supabase migration by modernizing Deno 2 imports, extracting shared utilities, cleaning up the old Laravel stack, and deploying.

**Architecture:** Three new shared files (`deno.json` import map, `_shared/cors.ts`, `_shared/auth.ts`) underpin all 6 edge functions. Each function is updated once: replace deprecated `deno.land/std` and `esm.sh` imports with native `Deno.serve()` and npm specifiers, then swap duplicated auth/CORS boilerplate for the shared helpers. Finally, old Laravel files are deleted, docs updated, and migrations + functions deployed to the linked Supabase project (`eaqqcddvppuiahoeturs`).

**Tech Stack:** Deno 2, Supabase Edge Functions, Supabase JS SDK v2 (npm specifier), PostgreSQL (via PostgREST views)

## Global Constraints

- Deno 2 runtime (`deno_version = 2` in config.toml)
- Use native `Deno.serve()` — no `deno.land/std` HTTP imports
- Use npm specifier `npm:@supabase/supabase-js@2` via import map — no `esm.sh` imports
- All edge function files remain at `supabase/functions/<name>/index.ts`
- Shared utilities under `supabase/functions/_shared/` (underscore prefix prevents deploy as standalone function)
- Supabase project ref: `eaqqcddvppuiahoeturs`

---

### Task 1: Create shared infrastructure (deno.json, cors.ts, auth.ts)

**Files:**
- Create: `supabase/functions/deno.json`
- Create: `supabase/functions/_shared/cors.ts`
- Create: `supabase/functions/_shared/auth.ts`

**Interfaces:**
- Produces: `CORS_HEADERS` constant, `corsResponse()` function
- Produces: `getSupabaseAdmin()` function, `requireAdmin(req)` function

- [ ] **Step 1: Create deno.json import map**

```bash
mkdir -p supabase/functions/_shared
```

Write `supabase/functions/deno.json`:

```json
{
  "imports": {
    "@supabase/supabase-js": "npm:@supabase/supabase-js@2"
  }
}
```

- [ ] **Step 2: Create _shared/cors.ts**

Write `supabase/functions/_shared/cors.ts`:

```typescript
// Shared CORS headers and preflight helper for all edge functions.

export const CORS_HEADERS: Record<string, string> = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
};

export function corsResponse(): Response {
  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}
```

- [ ] **Step 3: Create _shared/auth.ts**

Write `supabase/functions/_shared/auth.ts`:

```typescript
// Shared auth helpers for edge functions.
// Provides a cached service_role Supabase client and a requireAdmin()
// guard that validates the JWT, checks is_admin, and returns either
// the authenticated user or an error Response.

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { CORS_HEADERS } from "./cors.ts";

const PROJECT_URL = Deno.env.get("PROJECT_URL")!;
const PROJECT_SERVICE_ROLE_KEY = Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!;

let _supabaseAdmin: SupabaseClient | null = null;

/** Cached service_role client — reuse across warm requests. */
export function getSupabaseAdmin(): SupabaseClient {
  if (!_supabaseAdmin) {
    _supabaseAdmin = createClient(PROJECT_URL, PROJECT_SERVICE_ROLE_KEY);
  }
  return _supabaseAdmin;
}

export interface AuthResult {
  user: Record<string, unknown> | null;
  error: Response | null;
}

/**
 * Authenticate the request and verify the user is an admin.
 * Returns { user, error: null } on success, or { user: null, error: Response } on failure.
 * The caller should return the error Response immediately.
 */
export async function requireAdmin(req: Request): Promise<AuthResult> {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return {
      user: null,
      error: new Response(
        JSON.stringify({ message: "Unauthenticated" }),
        { headers: CORS_HEADERS, status: 401 },
      ),
    };
  }

  const token = authHeader.replace("Bearer ", "");
  const {
    data: { user },
    error: authError,
  } = await getSupabaseAdmin().auth.getUser(token);

  if (authError || !user) {
    return {
      user: null,
      error: new Response(
        JSON.stringify({ message: "Unauthenticated" }),
        { headers: CORS_HEADERS, status: 401 },
      ),
    };
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("is_admin")
    .eq("id", user.id)
    .single();

  if (!profile?.is_admin) {
    return {
      user: null,
      error: new Response(
        JSON.stringify({ message: "Forbidden." }),
        { headers: CORS_HEADERS, status: 403 },
      ),
    };
  }

  return { user: user as Record<string, unknown>, error: null };
}
```

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/deno.json supabase/functions/_shared/
git commit -m "feat: add deno.json import map and shared auth/CORS utilities"
```

---

### Task 2: Update auth edge function

**Files:**
- Modify: `supabase/functions/auth/index.ts`

**Interfaces:**
- Consumes: `CORS_HEADERS`, `corsResponse` from `../_shared/cors.ts`
- Consumes: `getSupabaseAdmin` from `../_shared/auth.ts`

- [ ] **Step 1: Rewrite auth/index.ts with Deno 2 imports and shared utilities**

Write `supabase/functions/auth/index.ts`:

```typescript
// ============================================================================
// Supabase Edge Function: auth
// Handles: GET /auth/me, POST /auth/login, POST /auth/logout
//
// Thin wrapper around Supabase Auth that returns the enriched user object
// with `is_admin` from public.users.
// ============================================================================

import { createClient } from "@supabase/supabase-js";
import { CORS_HEADERS, corsResponse } from "../_shared/cors.ts";
import { getSupabaseAdmin } from "../_shared/auth.ts";

const PROJECT_URL = Deno.env.get("PROJECT_URL")!;
const PROJECT_ANON_KEY = Deno.env.get("PROJECT_ANON_KEY")!;

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;

  if (method === "OPTIONS") {
    return corsResponse();
  }

  const path = url.pathname.replace(/^\/auth\/?/, "");

  try {
    switch (method) {
      case "GET": {
        if (path === "me" || path === "") {
          return await handleMe(req);
        }
        return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
      }
      case "POST": {
        if (path === "login") {
          return await handleLogin(req);
        }
        if (path === "logout") {
          return await handleLogout(req);
        }
        return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
      }
      default:
        return new Response(JSON.stringify({ message: "Method not allowed" }), { headers: CORS_HEADERS, status: 405 });
    }
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(error) }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }
});

// GET /auth/me — returns enriched user with is_admin from public.users
async function handleMe(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers: CORS_HEADERS, status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error } = await getSupabaseAdmin().auth.getUser(token);

  if (error || !user) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers: CORS_HEADERS, status: 401 });
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("id, name, email, is_admin, created_at")
    .eq("id", user.id)
    .single();

  return new Response(JSON.stringify({ data: profile || user }), { headers: CORS_HEADERS, status: 200 });
}

// POST /auth/login — proxy to Supabase Auth and enrich with user data
async function handleLogin(req: Request) {
  const body = await req.json();
  const { email, password } = body;

  if (!email || !password) {
    return new Response(
      JSON.stringify({ message: "The email and password fields are required." }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const authClient = createClient(PROJECT_URL, PROJECT_ANON_KEY);
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    return new Response(JSON.stringify({ message: "Invalid credentials" }), { headers: CORS_HEADERS, status: 401 });
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("id, name, email, is_admin, created_at")
    .eq("id", data.user.id)
    .single();

  return new Response(
    JSON.stringify({
      data: {
        user: profile || data.user,
        token: data.session?.access_token,
      },
    }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

// POST /auth/logout — proxy to Supabase Auth
async function handleLogout(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers: CORS_HEADERS, status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");
  const { error } = await getSupabaseAdmin().auth.admin.signOut(token);

  if (error) {
    return new Response(JSON.stringify({ message: "Logout failed" }), { headers: CORS_HEADERS, status: 500 });
  }

  return new Response(JSON.stringify({ message: "Logged out successfully" }), { headers: CORS_HEADERS, status: 200 });
}
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/auth/index.ts
git commit -m "refactor: update auth function to Deno 2, use shared utilities"
```

---

### Task 3: Update admin-posts edge function

**Files:**
- Modify: `supabase/functions/admin-posts/index.ts`

**Interfaces:**
- Consumes: `CORS_HEADERS`, `corsResponse` from `../_shared/cors.ts`
- Consumes: `requireAdmin`, `getSupabaseAdmin` from `../_shared/auth.ts`

- [ ] **Step 1: Rewrite admin-posts/index.ts with Deno 2 imports and shared utilities**

Write `supabase/functions/admin-posts/index.ts`:

```typescript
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
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/admin-posts/index.ts
git commit -m "refactor: update admin-posts to Deno 2, use shared utilities"
```

---

### Task 4: Update admin-projects edge function

**Files:**
- Modify: `supabase/functions/admin-projects/index.ts`

**Interfaces:**
- Consumes: `CORS_HEADERS`, `corsResponse` from `../_shared/cors.ts`
- Consumes: `requireAdmin`, `getSupabaseAdmin` from `../_shared/auth.ts`

- [ ] **Step 1: Rewrite admin-projects/index.ts with Deno 2 imports and shared utilities**

Write `supabase/functions/admin-projects/index.ts`:

```typescript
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
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/admin-projects/index.ts
git commit -m "refactor: update admin-projects to Deno 2, use shared utilities"
```

---

### Task 5: Update admin-novels-chapters edge function

**Files:**
- Modify: `supabase/functions/admin-novels-chapters/index.ts`

**Interfaces:**
- Consumes: `CORS_HEADERS`, `corsResponse` from `../_shared/cors.ts`
- Consumes: `requireAdmin`, `getSupabaseAdmin` from `../_shared/auth.ts`

- [ ] **Step 1: Rewrite admin-novels-chapters/index.ts with Deno 2 imports and shared utilities**

Write `supabase/functions/admin-novels-chapters/index.ts`:

```typescript
// ============================================================================
// Supabase Edge Function: admin-novels-chapters
// Handles:
//   POST/PUT/DELETE /admin/novels
//   POST/PUT/DELETE /admin/novels/{novelId}/chapters
//   POST/PUT/DELETE /admin/novels/{novelId}/chapters/{chapterId}
//
// Business Logic:
// - Novel: slug auto-generation, soft delete
// - Chapter: word_count computation (strip HTML tags, count words)
// - Chapter: auto-set published_at when publishing
// - Chapter: ownership check (chapter.novel_id == novel.id)
// - Soft delete on both novels and chapters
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

function computeWordCount(content: string): number {
  const stripped = content.replace(/<[^>]*>/g, "");
  const words = stripped.split(/\s+/).filter((w) => w.length > 0);
  return words.length;
}

interface RouteParts {
  novelId: string | null;
  chapters: boolean;
  chapterId: string | null;
}

function parsePath(pathname: string): RouteParts {
  const parts = pathname.replace(/^\/(admin-novels-chapters|admin\/novels)\/?/, "").split("/");
  return {
    novelId: parts[0] || null,
    chapters: parts[1] === "chapters",
    chapterId: parts[2] || null,
  };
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
    const { novelId, chapters, chapterId } = parsePath(url.pathname);

    if (chapters) {
      if (!novelId) {
        return new Response(JSON.stringify({ message: "Novel ID is required" }), { headers: CORS_HEADERS, status: 400 });
      }

      const { data: novel } = await getSupabaseAdmin()
        .from("novels")
        .select("id")
        .eq("id", novelId)
        .is("deleted_at", null)
        .single();

      if (!novel) {
        return new Response(JSON.stringify({ message: "Novel not found" }), { headers: CORS_HEADERS, status: 404 });
      }

      switch (method) {
        case "POST":
          return await handleChapterCreate(req, novelId);
        case "PUT":
          return await handleChapterUpdate(req, novelId, chapterId);
        case "DELETE":
          return await handleChapterDelete(novelId, chapterId);
        default:
          return new Response(JSON.stringify({ message: "Method not allowed" }), { headers: CORS_HEADERS, status: 405 });
      }
    } else {
      switch (method) {
        case "POST":
          return await handleNovelCreate(req, user!);
        case "PUT":
          return await handleNovelUpdate(req, novelId);
        case "DELETE":
          return await handleNovelDelete(novelId);
        default:
          return new Response(JSON.stringify({ message: "Method not allowed" }), { headers: CORS_HEADERS, status: 405 });
      }
    }
  } catch (err) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(err) }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }
});

// ============================================================================
// NOVEL HANDLERS
// ============================================================================

async function handleNovelCreate(req: Request, user: Record<string, unknown>) {
  const body = await req.json();
  const slug = body.slug || slugify(body.title || "");

  const { data: existing } = await getSupabaseAdmin()
    .from("novels")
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

  const { data: novel, error: insertError } = await getSupabaseAdmin()
    .from("novels")
    .insert({
      user_id: user.id,
      title: body.title,
      slug,
      description: body.description || null,
      cover_image: body.cover_image || null,
      genre: body.genre || null,
      status: body.status || "ongoing",
      is_featured: body.is_featured || false,
    })
    .select()
    .single();

  if (insertError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [insertError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const { data: fullNovel } = await getSupabaseAdmin()
    .from("novel_detail_view")
    .select("*")
    .eq("id", novel.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Novel created successfully", data: fullNovel }),
    { headers: CORS_HEADERS, status: 201 },
  );
}

async function handleNovelUpdate(req: Request, novelId: string | null) {
  if (!novelId) {
    return new Response(JSON.stringify({ message: "Novel ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const body = await req.json();
  let slug: string | undefined;

  if (!body.slug && body.title) {
    slug = slugify(body.title);
    const { data: existing } = await getSupabaseAdmin()
      .from("novels")
      .select("id")
      .eq("slug", slug)
      .is("deleted_at", null)
      .neq("id", novelId)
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
  if (body.description !== undefined) updateData.description = body.description;
  if (body.cover_image !== undefined) updateData.cover_image = body.cover_image;
  if (body.genre !== undefined) updateData.genre = body.genre;
  if (body.status !== undefined) updateData.status = body.status;
  if (body.is_featured !== undefined) updateData.is_featured = body.is_featured;

  const { error: updateError } = await getSupabaseAdmin()
    .from("novels")
    .update(updateData)
    .eq("id", novelId);

  if (updateError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [updateError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const { data: fullNovel } = await getSupabaseAdmin()
    .from("novel_detail_view")
    .select("*")
    .eq("id", novelId)
    .single();

  return new Response(
    JSON.stringify({ message: "Novel updated successfully", data: fullNovel }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

async function handleNovelDelete(novelId: string | null) {
  if (!novelId) {
    return new Response(JSON.stringify({ message: "Novel ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const { error } = await getSupabaseAdmin()
    .from("novels")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", novelId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error: error.message }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}

// ============================================================================
// CHAPTER HANDLERS
// ============================================================================

async function handleChapterCreate(req: Request, novelId: string) {
  const body = await req.json();
  const wordCount = computeWordCount(body.content || "");
  const isPublishing = (body.status || "draft") === "published";
  const publishedAt = isPublishing && !body.published_at
    ? new Date().toISOString()
    : body.published_at || null;

  const { data: chapter, error: insertError } = await getSupabaseAdmin()
    .from("chapters")
    .insert({
      novel_id: novelId,
      title: body.title,
      chapter_number: body.chapter_number,
      content: body.content || "",
      word_count: body.word_count ?? wordCount,
      status: body.status || "draft",
      published_at: publishedAt,
    })
    .select()
    .single();

  if (insertError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [insertError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const { data: fullChapter } = await getSupabaseAdmin()
    .from("chapter_detail_view")
    .select("*")
    .eq("id", chapter.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Chapter created successfully", data: fullChapter }),
    { headers: CORS_HEADERS, status: 201 },
  );
}

async function handleChapterUpdate(
  req: Request,
  novelId: string,
  chapterId: string | null,
) {
  if (!chapterId) {
    return new Response(JSON.stringify({ message: "Chapter ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const { data: currentChapter } = await getSupabaseAdmin()
    .from("chapters")
    .select("novel_id, status, content")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!currentChapter) {
    return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
  }

  if (currentChapter.novel_id !== Number(novelId)) {
    return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
  }

  const body = await req.json();

  let wordCount: number | undefined;
  if (body.content !== undefined) {
    wordCount = body.word_count ?? computeWordCount(body.content);
  }

  let publishedAt: string | null | undefined;
  if (body.status === "published" && currentChapter.status !== "published") {
    publishedAt = new Date().toISOString();
  } else if (body.published_at !== undefined) {
    publishedAt = body.published_at;
  }

  const updateData: Record<string, unknown> = {};
  if (body.title !== undefined) updateData.title = body.title;
  if (body.chapter_number !== undefined) updateData.chapter_number = body.chapter_number;
  if (body.content !== undefined) updateData.content = body.content;
  if (wordCount !== undefined) updateData.word_count = wordCount;
  if (body.status !== undefined) updateData.status = body.status;
  if (publishedAt !== undefined) updateData.published_at = publishedAt;

  const { error: updateError } = await getSupabaseAdmin()
    .from("chapters")
    .update(updateData)
    .eq("id", chapterId);

  if (updateError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [updateError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const { data: fullChapter } = await getSupabaseAdmin()
    .from("chapter_detail_view")
    .select("*")
    .eq("id", chapterId)
    .single();

  return new Response(
    JSON.stringify({ message: "Chapter updated successfully", data: fullChapter }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

async function handleChapterDelete(novelId: string, chapterId: string | null) {
  if (!chapterId) {
    return new Response(JSON.stringify({ message: "Chapter ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const { data: chapter } = await getSupabaseAdmin()
    .from("chapters")
    .select("novel_id")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!chapter || chapter.novel_id !== Number(novelId)) {
    return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
  }

  const { error } = await getSupabaseAdmin()
    .from("chapters")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", chapterId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error: error.message }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/admin-novels-chapters/index.ts
git commit -m "refactor: update admin-novels-chapters to Deno 2, use shared utilities"
```

---

### Task 6: Update admin-media edge function

**Files:**
- Modify: `supabase/functions/admin-media/index.ts`

**Interfaces:**
- Consumes: `CORS_HEADERS`, `corsResponse` from `../_shared/cors.ts`
- Consumes: `requireAdmin`, `getSupabaseAdmin` from `../_shared/auth.ts`

- [ ] **Step 1: Rewrite admin-media/index.ts with Deno 2 imports and shared utilities**

Write `supabase/functions/admin-media/index.ts`:

```typescript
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
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/admin-media/index.ts
git commit -m "refactor: update admin-media to Deno 2, use shared utilities"
```

---

### Task 7: Update admin-settings edge function

**Files:**
- Modify: `supabase/functions/admin-settings/index.ts`

**Interfaces:**
- Consumes: `CORS_HEADERS`, `corsResponse` from `../_shared/cors.ts`
- Consumes: `requireAdmin`, `getSupabaseAdmin` from `../_shared/auth.ts`

- [ ] **Step 1: Rewrite admin-settings/index.ts with Deno 2 imports and shared utilities**

Write `supabase/functions/admin-settings/index.ts`:

```typescript
// ============================================================================
// Supabase Edge Function: admin-settings
// Handles: PUT /admin/settings
//
// Business Logic:
// - Accept { settings: [{ key, value }, ...] }
// - Bulk upsert: INSERT ... ON CONFLICT (key) DO UPDATE
// ============================================================================

import { CORS_HEADERS, corsResponse } from "../_shared/cors.ts";
import { getSupabaseAdmin, requireAdmin } from "../_shared/auth.ts";

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;

  if (method === "OPTIONS") {
    return corsResponse();
  }

  if (method !== "PUT") {
    return new Response(JSON.stringify({ message: "Method not allowed" }), { headers: CORS_HEADERS, status: 405 });
  }

  const { user, error } = await requireAdmin(req);
  if (error) return error;

  try {
    const body = await req.json();
    const settings = body.settings;

    if (!Array.isArray(settings)) {
      return new Response(
        JSON.stringify({ message: "Validation failed", errors: { settings: ["The settings field must be an array."] } }),
        { headers: CORS_HEADERS, status: 422 },
      );
    }

    const errors: string[] = [];
    for (const setting of settings) {
      if (!setting.key) {
        errors.push("Each setting must have a 'key' field");
        continue;
      }

      const { error: upsertError } = await getSupabaseAdmin()
        .from("site_settings")
        .upsert({
          key: setting.key,
          value: setting.value ?? "",
          type: setting.type || "string",
          updated_at: new Date().toISOString(),
        }, { onConflict: "key" });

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
      JSON.stringify({
        message: "Settings updated successfully",
        data: updatedSettings,
      }),
      { headers: CORS_HEADERS, status: 200 },
    );
  } catch (err) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(err) }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }
});
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/admin-settings/index.ts
git commit -m "refactor: update admin-settings to Deno 2, use shared utilities"
```

---

### Task 8: Clean up old Laravel stack and update docs

**Files:**
- Delete: `backend/` (entire directory)
- Delete: `deployment/` (entire directory)
- Delete: `docker-compose.yml`
- Modify: `CLAUDE.md`
- Modify: `.env.example`
- Modify: `README.md`

**Interfaces:** None — this is a cleanup task with no dependencies on other tasks.

- [ ] **Step 1: Delete old Laravel backend and Docker files**

```bash
git rm -rf backend/
git rm -rf deployment/
git rm docker-compose.yml
```

- [ ] **Step 2: Update CLAUDE.md**

Write `CLAUDE.md`:

```markdown
# CLAUDE.md

Personal blog backend — Supabase-powered REST API with PostgreSQL, Auth, Storage, and Deno Edge Functions.

## Project Overview

Three-layer personal website system:
1. **Website** — public-facing display of portfolio, blog, novels
2. **CMS** — admin panel to manage all content (CRUD)
3. **Backend (this repo)** — Supabase database + Deno Edge Functions API

## Project Structure

```
personal_blog_backend_deno/
├── supabase/
│   ├── config.toml              # Supabase project configuration
│   ├── migrations/              # 7 PostgreSQL migration files
│   ├── seed.sql                 # Seed data (categories, tags, sample content)
│   └── functions/               # Deno Edge Functions
│       ├── deno.json            # Import map (npm specifiers)
│       ├── _shared/             # Shared utilities (auth, cors)
│       │   ├── auth.ts          # requireAdmin(), getSupabaseAdmin()
│       │   └── cors.ts          # CORS_HEADERS, corsResponse()
│       ├── auth/                # GET /auth/me, POST /auth/login, POST /auth/logout
│       ├── admin-posts/         # POST/PUT/DELETE /admin/posts
│       ├── admin-projects/      # POST/PUT/DELETE /admin/projects
│       ├── admin-novels-chapters/ # POST/PUT/DELETE /admin/novels[/{id}/chapters[/{id}]]
│       ├── admin-media/         # POST/DELETE /admin/media
│       └── admin-settings/      # PUT /admin/settings
└── CLAUDE.md
```

## Commands

```bash
# Local development (requires Supabase CLI + Docker)
supabase start                     # Start local Supabase stack
supabase functions serve           # Start local edge function server

# Database
supabase db push                   # Push migrations to remote
supabase db reset                  # Reset local DB and re-run migrations + seed

# Deployment
supabase functions deploy          # Deploy all edge functions
supabase functions deploy <name>   # Deploy a single function
supabase secrets set --env-file .env  # Set environment variables

# After first deploy, create an admin user:
#   1. Go to Supabase Dashboard → Authentication → Users → Add User
#   2. UPDATE public.users SET is_admin = TRUE WHERE email = '<email>';
#   3. Call SELECT seed_sample_data(); to populate sample content
```

## Architecture

**Pattern: Edge Functions for writes, PostgREST views for reads.**

- **Public GET endpoints** — served directly by PostgREST via database views (no edge functions needed)
- **Auth endpoints** — thin wrapper around Supabase Auth that enriches with `is_admin` from `public.users`
- **Admin write endpoints** — Deno edge functions that authenticate via JWT, verify `is_admin`, then perform CRUD

### Edge Functions (6)

| Function | Routes |
|---|---|
| `auth` | GET /auth/me, POST /auth/login, POST /auth/logout |
| `admin-posts` | POST/PUT/DELETE /admin/posts |
| `admin-projects` | POST/PUT/DELETE /admin/projects |
| `admin-novels-chapters` | POST/PUT/DELETE /admin/novels, /admin/novels/{id}/chapters |
| `admin-media` | POST/DELETE /admin/media |
| `admin-settings` | PUT /admin/settings |

### Database (PostgreSQL via PostgREST)

| View | Purpose |
|---|---|
| `post_list_view` | Blog post list (no content field) |
| `post_detail_view` | Single blog post (with content) |
| `project_list_view` | Project list (no content/images) |
| `project_detail_view` | Single project (with content + images) |
| `novel_list_view` | Novel list (truncated description) |
| `novel_detail_view` | Single novel (with all chapters) |
| `chapter_list_view` | Chapter list (no content) |
| `chapter_detail_view` | Single chapter (with content) |
| `category_view` | Categories with post counts |
| `tag_view` | Tags with post counts |
| `technology_view` | Technologies |
| `media_view` | Media with uploader info |
| `dashboard_stats_view` | Aggregate counts for admin dashboard |

### RPC Functions

| Function | Purpose |
|---|---|
| `health_check()` | Health check endpoint |
| `increment_post_view(slug)` | Increment post view count |
| `increment_novel_view(slug)` | Increment novel view count |
| `increment_chapter_view(slug, num)` | Increment chapter view count |
| `filter_posts_by_category(slug)` | Filter posts by category |
| `filter_posts_by_tag(slug)` | Filter posts by tag |
| `filter_novels_by_genre(genre)` | Filter novels by genre |
| `seed_sample_data()` | Seed sample posts, projects, novels |

## API Routes

```
# Public (PostgREST — no edge functions needed)
GET    /rest/v1/post_list_view?status=eq.published&order=published_at.desc
GET    /rest/v1/post_detail_view?slug=eq.{slug}
GET    /rest/v1/project_list_view?status=eq.published
GET    /rest/v1/project_detail_view?slug=eq.{slug}
GET    /rest/v1/novel_list_view?status=neq.draft
GET    /rest/v1/novel_detail_view?slug=eq.{slug}
GET    /rest/v1/chapter_list_view?novel_id=eq.{id}
GET    /rest/v1/chapter_detail_view?id=eq.{id}
GET    /rest/v1/category_view
GET    /rest/v1/tag_view
GET    /rest/v1/technology_view
GET    /rest/v1/site_settings
GET    /rest/v1/rpc/health_check

# Auth (Edge Function)
POST   /functions/v1/auth/login
POST   /functions/v1/auth/logout
GET    /functions/v1/auth/me

# Admin (Edge Functions — require Bearer token + is_admin)
GET    /rest/v1/dashboard_stats_view           (PostgREST)
POST   /functions/v1/admin-posts
PUT    /functions/v1/admin-posts/{id}
DELETE /functions/v1/admin-posts/{id}
POST   /functions/v1/admin-projects
PUT    /functions/v1/admin-projects/{id}
DELETE /functions/v1/admin-projects/{id}
POST   /functions/v1/admin-novels-chapters
PUT    /functions/v1/admin-novels-chapters/{id}
DELETE /functions/v1/admin-novels-chapters/{id}
POST   /functions/v1/admin-novels-chapters/{id}/chapters
PUT    /functions/v1/admin-novels-chapters/{id}/chapters/{chId}
DELETE /functions/v1/admin-novels-chapters/{id}/chapters/{chId}
POST   /functions/v1/admin-media
DELETE /functions/v1/admin-media/{id}
PUT    /functions/v1/admin-settings
```

## Auth & Security

- **Auth:** Supabase Auth (JWT-based, replaces Laravel Sanctum)
- **RLS:** Row Level Security on all tables — public can read published content, admin can write
- **Edge functions:** Use `requireAdmin()` guard that validates JWT and checks `is_admin`
- **Storage:** Media bucket — public read, admin-only upload/delete

## Tech Stack

- **Supabase** — PostgreSQL, Auth, Storage, Edge Functions
- **Deno 2** — Edge Function runtime
- **PostgREST** — Auto-generated REST API from database views
- **Supabase JS SDK v2** — Database and Auth client
```

- [ ] **Step 3: Update .env.example**

Write `.env.example`:

```bash
# Supabase project credentials
# Copy to supabase/functions/.env for local development
# Set via supabase secrets set --env-file .env for production

SUPABASE_URL=https://eaqqcddvppuiahoeturs.supabase.co
SUPABASE_ANON_KEY=your-anon-key-here
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key-here

# Edge Function runtime uses these env var names:
PROJECT_URL=https://eaqqcddvppuiahoeturs.supabase.co
PROJECT_ANON_KEY=your-anon-key-here
PROJECT_SERVICE_ROLE_KEY=your-service-role-key-here
```

- [ ] **Step 4: Update README.md**

Read the current README first:

```bash
cat README.md
```

Then write `README.md`:

```markdown
# Personal Blog Backend

Supabase-powered REST API for my personal blog, portfolio, and novels site.

## Tech Stack

- **Supabase** — PostgreSQL database, Auth, Storage, Edge Functions
- **Deno 2** — Edge Function runtime (TypeScript)
- **PostgREST** — Auto-generated REST API from database views

## Project Structure

```
supabase/
├── config.toml              # Supabase project config
├── migrations/              # PostgreSQL migrations (7 files)
├── seed.sql                 # Seed data
└── functions/               # Deno Edge Functions
    ├── _shared/             # Shared auth + CORS utilities
    ├── auth/                # Login, logout, me
    ├── admin-posts/         # Blog post CRUD
    ├── admin-projects/      # Project CRUD
    ├── admin-novels-chapters/ # Novel + chapter CRUD
    ├── admin-media/         # File upload/delete
    └── admin-settings/      # Site settings
```

## Getting Started

### Prerequisites

- [Supabase CLI](https://supabase.com/docs/guides/cli) 2.x+
- [Docker](https://docs.docker.com/get-docker/) (for local dev)

### Local Development

```bash
# Start local Supabase stack
supabase start

# Serve edge functions locally
supabase functions serve

# The API is available at:
# - PostgREST: http://127.0.0.1:54321/rest/v1/
# - Edge Functions: http://127.0.0.1:54321/functions/v1/
# - Studio: http://127.0.0.1:54323/
```

### Set Environment Variables

```bash
# For local function development, create supabase/functions/.env:
PROJECT_URL=http://127.0.0.1:54321
PROJECT_ANON_KEY=your-local-anon-key
PROJECT_SERVICE_ROLE_KEY=your-local-service-role-key
```

### Create Admin User

```bash
# 1. Create user via Supabase Auth (Dashboard or API)
# 2. Mark as admin:
supabase db push  # ensure migrations are applied
# Then in Supabase Studio SQL editor:
UPDATE public.users SET is_admin = TRUE WHERE email = 'your-email@example.com';

# 3. Seed sample data:
SELECT seed_sample_data();
```

### Deploy to Production

```bash
# Link to Supabase project (first time)
supabase link --project-ref eaqqcddvppuiahoeturs

# Push migrations
supabase db push

# Set production secrets
supabase secrets set --env-file .env

# Deploy all edge functions
supabase functions deploy
```

## API Endpoints

### Public (PostgREST)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/rest/v1/post_list_view` | Published posts |
| GET | `/rest/v1/post_detail_view?slug=eq.{slug}` | Single post |
| GET | `/rest/v1/project_list_view` | Published projects |
| GET | `/rest/v1/project_detail_view?slug=eq.{slug}` | Single project |
| GET | `/rest/v1/novel_list_view` | Novels |
| GET | `/rest/v1/novel_detail_view?slug=eq.{slug}` | Single novel |
| GET | `/rest/v1/category_view` | Categories |
| GET | `/rest/v1/tag_view` | Tags |
| GET | `/rest/v1/site_settings` | Site settings |
| GET | `/rest/v1/rpc/health_check` | Health check |

### Auth (Edge Function)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/functions/v1/auth/login` | Login |
| POST | `/functions/v1/auth/logout` | Logout |
| GET | `/functions/v1/auth/me` | Current user |

### Admin (Edge Functions — Bearer token required)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/functions/v1/admin-posts` | Create post |
| PUT | `/functions/v1/admin-posts/{id}` | Update post |
| DELETE | `/functions/v1/admin-posts/{id}` | Delete post |
| POST | `/functions/v1/admin-projects` | Create project |
| PUT | `/functions/v1/admin-projects/{id}` | Update project |
| DELETE | `/functions/v1/admin-projects/{id}` | Delete project |
| POST | `/functions/v1/admin-novels-chapters` | Create novel |
| PUT | `/functions/v1/admin-novels-chapters/{id}` | Update novel |
| DELETE | `/functions/v1/admin-novels-chapters/{id}` | Delete novel |
| POST | `/functions/v1/admin-novels-chapters/{id}/chapters` | Create chapter |
| PUT | `/functions/v1/admin-novels-chapters/{id}/chapters/{chId}` | Update chapter |
| DELETE | `/functions/v1/admin-novels-chapters/{id}/chapters/{chId}` | Delete chapter |
| POST | `/functions/v1/admin-media` | Upload media |
| DELETE | `/functions/v1/admin-media/{id}` | Delete media |
| PUT | `/functions/v1/admin-settings` | Update settings |
```

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "chore: remove old Laravel stack, update docs for Supabase"
```

---

### Task 9: Deploy to Supabase

**Files:** None (deployment only)

**Interfaces:** None

- [ ] **Step 1: Verify Supabase CLI is installed and linked**

```bash
supabase --version
```

Expected: version 2.x or higher.

```bash
supabase link --project-ref eaqqcddvppuiahoeturs
```

- [ ] **Step 2: Push database migrations**

```bash
supabase db push
```

Expected: all 7 migrations applied successfully to `eaqqcddvppuiahoeturs`.

- [ ] **Step 3: Set production environment variables**

Before running, ensure `.env` has the correct production values for:
- `PROJECT_URL=https://eaqqcddvppuiahoeturs.supabase.co`
- `PROJECT_ANON_KEY=<from Supabase Dashboard → Settings → API>`
- `PROJECT_SERVICE_ROLE_KEY=<from Supabase Dashboard → Settings → API>`

```bash
supabase secrets set --env-file .env
```

- [ ] **Step 4: Deploy all edge functions**

```bash
supabase functions deploy
```

Expected: all 6 functions deployed successfully.

- [ ] **Step 5: Verify deployment**

Test the health check endpoint:

```bash
curl -s https://eaqqcddvppuiahoeturs.supabase.co/rest/v1/rpc/health_check
```

Expected: `{"status":"ok"}`

- [ ] **Step 6: Run seed data**

After creating an admin user via Supabase Dashboard:

```bash
# Call the seed_sample_data RPC (requires service_role key)
curl -X POST https://eaqqcddvppuiahoeturs.supabase.co/rest/v1/rpc/seed_sample_data \
  -H "apikey: <service_role_key>" \
  -H "Authorization: Bearer <service_role_key>"
```

Expected: JSON with counts of seeded records.

- [ ] **Step 7: Commit deploy notes**

```bash
git add -A
git commit -m "docs: add deployment verification notes"
```
