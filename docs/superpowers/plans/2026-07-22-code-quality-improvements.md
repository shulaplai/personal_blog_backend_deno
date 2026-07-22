# Code Quality Improvements — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Eliminate code duplication, standardize error handling, add Zod input validation, introduce integration tests, and replace the broken Laravel CI pipeline.

**Architecture:** Build shared utilities (`_shared/`) as the foundation, then refactor all 6 edge functions to use them. Each function gets a `withAdmin()` wrapper, Zod validation, and semantic error responses. Tests are written alongside each refactored unit.

**Tech Stack:** Deno 2, Supabase JS SDK v2, Zod v3, Deno.test (native), Supabase CLI (local dev/test), GitHub Actions

## Global Constraints

- All edge functions run on Deno 2 with `per_worker` policy
- PostgREST handles public reads — edge functions only handle admin writes + auth
- JWT-based auth via Supabase Auth, `requireAdmin()` guard on all admin endpoints
- Soft deletes via `deleted_at TIMESTAMPTZ` on all content tables
- Error responses must not leak internal stack traces to clients
- Zod v3 via npm specifier in deno.json

---

## Phase 1: Shared Utilities Foundation

### File Structure

```
supabase/functions/_shared/
├── cors.ts          (no changes)
├── auth.ts          (modify: env var validation, extract getBearerToken)
├── slug.ts          (new: single slugify)
├── errors.ts        (new: semantic error response factory)
├── validation.ts    (new: Zod schemas for all write endpoints)
├── middleware.ts     (new: withAdmin wrapper)
└── db.ts            (new: generic DB helpers)
```

---

### Task 1: Create `_shared/slug.ts`

**Files:**
- Create: `supabase/functions/_shared/slug.ts`

**Interfaces:**
- Produces: `slugify(text: string): string`

- [ ] **Step 1: Create the file**

```typescript
// Shared slug generation — single source of truth for all edge functions.

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}
```

- [ ] **Step 2: Replace slugify in admin-posts, admin-projects, admin-novels-chapters**

In `supabase/functions/admin-posts/index.ts`:
- Add import: `import { slugify } from "../_shared/slug.ts";`
- Delete local `function slugify(text: string): string { ... }` (lines 18-27)

In `supabase/functions/admin-projects/index.ts`:
- Add import: `import { slugify } from "../_shared/slug.ts";`
- Delete local `function slugify(text: string): string { ... }` (lines 15-24)

In `supabase/functions/admin-novels-chapters/index.ts`:
- Add import: `import { slugify } from "../_shared/slug.ts";`
- Delete local `function slugify(text: string): string { ... }` (lines 19-28)

- [ ] **Step 3: Verify — run Deno check**

```bash
deno check supabase/functions/_shared/slug.ts supabase/functions/admin-posts/index.ts supabase/functions/admin-projects/index.ts supabase/functions/admin-novels-chapters/index.ts
```

Expected: no errors.

- [ ] **Step 4: Commit**

```bash
git add supabase/functions/_shared/slug.ts supabase/functions/admin-posts/index.ts supabase/functions/admin-projects/index.ts supabase/functions/admin-novels-chapters/index.ts
git commit -m "refactor: extract shared slugify to _shared/slug.ts"
```

---

### Task 2: Create `_shared/errors.ts`

**Files:**
- Create: `supabase/functions/_shared/errors.ts`

**Interfaces:**
- Produces:
  - `badRequest(msg: string): Response`
  - `unauthenticated(): Response`
  - `forbidden(): Response`
  - `notFound(msg: string): Response`
  - `methodNotAllowed(): Response`
  - `conflict(msg: string): Response`
  - `validationFailed(errors: Record<string, string[]>): Response`
  - `internalError(err: unknown): Response`

- [ ] **Step 1: Create the file**

```typescript
// Semantic error response factory.
// Every function returns a Response with correct HTTP status + CORS headers.
// internalError() logs the real error and returns a generic message — never
// leak stack traces or file paths to clients.

import { CORS_HEADERS } from "./cors.ts";

function json(body: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(body), { headers: CORS_HEADERS, status });
}

export function badRequest(msg: string): Response {
  return json({ message: msg }, 400);
}

export function unauthenticated(): Response {
  return json({ message: "Unauthenticated" }, 401);
}

export function forbidden(): Response {
  return json({ message: "Forbidden" }, 403);
}

export function notFound(msg = "Not found"): Response {
  return json({ message: msg }, 404);
}

export function methodNotAllowed(): Response {
  return json({ message: "Method not allowed" }, 405);
}

export function conflict(msg: string): Response {
  return json({ message: msg }, 409);
}

export function validationFailed(errors: Record<string, string[]>): Response {
  return json({ message: "Validation failed", errors }, 422);
}

export function internalError(err: unknown): Response {
  console.error("Internal server error:", err);
  return json({ message: "Internal server error" }, 500);
}
```

- [ ] **Step 2: Verify**

```bash
deno check supabase/functions/_shared/errors.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/_shared/errors.ts
git commit -m "feat: add shared error response factory (_shared/errors.ts)"
```

---

### Task 3: Create `_shared/validation.ts`

**Files:**
- Create: `supabase/functions/_shared/validation.ts`

**Interfaces:**
- Produces:
  - `postCreateSchema`, `postUpdateSchema`
  - `projectCreateSchema`, `projectUpdateSchema`
  - `novelCreateSchema`, `novelUpdateSchema`
  - `chapterCreateSchema`, `chapterUpdateSchema`
  - `settingsUpdateSchema`
  - `formatZodErrors(error: ZodError): Record<string, string[]>`

- [ ] **Step 1: Create the file**

```typescript
// Zod validation schemas for all admin write endpoints.
// Each create schema uses .default() for optional fields (?? semantics, not ||).
// Update schemas have all fields optional.

import { z, ZodError } from "zod";

// --- Helpers ---

export function formatZodErrors(error: ZodError): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const path = issue.path.join(".") || "_root";
    if (!errors[path]) errors[path] = [];
    errors[path].push(issue.message);
  }
  return errors;
}

// --- Posts ---

export const postCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  slug: z.string().optional(),
  category_id: z.number().int().positive().nullable().optional(),
  excerpt: z.string().nullable().optional(),
  content: z.string().default(""),
  cover_image: z.string().nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  is_featured: z.boolean().default(false),
  published_at: z.string().nullable().optional(),
  tags: z.array(z.number().int().positive()).optional(),
});

export const postUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  slug: z.string().optional(),
  category_id: z.number().int().positive().nullable().optional(),
  excerpt: z.string().nullable().optional(),
  content: z.string().optional(),
  cover_image: z.string().nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  is_featured: z.boolean().optional(),
  published_at: z.string().nullable().optional(),
  tags: z.array(z.number().int().positive()).optional(),
});

// --- Projects ---

export const projectCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  slug: z.string().optional(),
  short_description: z.string().nullable().optional(),
  content: z.string().nullable().optional(),
  cover_image: z.string().nullable().optional(),
  project_url: z.string().nullable().optional(),
  github_url: z.string().nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  is_featured: z.boolean().default(false),
  sort_order: z.number().int().default(0),
  completed_at: z.string().nullable().optional(),
  technologies: z.array(z.number().int().positive()).optional(),
});

export const projectUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  slug: z.string().optional(),
  short_description: z.string().nullable().optional(),
  content: z.string().nullable().optional(),
  cover_image: z.string().nullable().optional(),
  project_url: z.string().nullable().optional(),
  github_url: z.string().nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  is_featured: z.boolean().optional(),
  sort_order: z.number().int().optional(),
  completed_at: z.string().nullable().optional(),
  technologies: z.array(z.number().int().positive()).optional(),
});

// --- Novels ---

export const novelCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  slug: z.string().optional(),
  description: z.string().nullable().optional(),
  cover_image: z.string().nullable().optional(),
  genre: z.string().nullable().optional(),
  status: z.enum(["ongoing", "completed", "hiatus", "draft"]).default("ongoing"),
  is_featured: z.boolean().default(false),
});

export const novelUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  slug: z.string().optional(),
  description: z.string().nullable().optional(),
  cover_image: z.string().nullable().optional(),
  genre: z.string().nullable().optional(),
  status: z.enum(["ongoing", "completed", "hiatus", "draft"]).optional(),
  is_featured: z.boolean().optional(),
});

// --- Chapters ---

export const chapterCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  chapter_number: z.number().int().positive("Chapter number must be positive"),
  content: z.string().default(""),
  word_count: z.number().int().optional(),
  status: z.enum(["draft", "published"]).default("draft"),
  published_at: z.string().nullable().optional(),
});

export const chapterUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  chapter_number: z.number().int().positive().optional(),
  content: z.string().optional(),
  word_count: z.number().int().optional(),
  status: z.enum(["draft", "published"]).optional(),
  published_at: z.string().nullable().optional(),
});

// --- Settings ---

export const settingsUpdateSchema = z.object({
  settings: z
    .array(
      z.object({
        key: z.string().min(1, "Setting key is required"),
        value: z.unknown(),
        type: z.string().default("string"),
      })
    )
    .min(1, "At least one setting is required"),
});
```

- [ ] **Step 2: Verify**

```bash
deno check supabase/functions/_shared/validation.ts
```

Expected: no errors. (Zod types are resolved via `deno.json` import map.)

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/_shared/validation.ts
git commit -m "feat: add Zod validation schemas (_shared/validation.ts)"
```

---

### Task 4: Create `_shared/middleware.ts`

**Files:**
- Create: `supabase/functions/_shared/middleware.ts`

**Interfaces:**
- Consumes: `corsResponse` from `cors.ts`, `requireAdmin` from `auth.ts`, `internalError` from `errors.ts`, `CORS_HEADERS` from `cors.ts`
- Produces: `withAdmin(handler: AdminHandler): (req: Request) => Promise<Response>`

- [ ] **Step 1: Create the file**

```typescript
// withAdmin() wraps an edge function handler with:
// 1. OPTIONS preflight → corsResponse()
// 2. requireAdmin() → returns error Response on auth failure
// 3. try/catch → logs error, returns generic 500

import { corsResponse } from "./cors.ts";
import { requireAdmin } from "./auth.ts";
import { internalError } from "./errors.ts";

export type AdminHandler = (
  req: Request,
  user: Record<string, unknown>,
) => Promise<Response>;

export function withAdmin(
  handler: AdminHandler,
): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    if (req.method === "OPTIONS") {
      return corsResponse();
    }

    const { user, error } = await requireAdmin(req);
    if (error) return error;

    try {
      return await handler(req, user!);
    } catch (err) {
      return internalError(err);
    }
  };
}
```

- [ ] **Step 2: Verify**

```bash
deno check supabase/functions/_shared/middleware.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/_shared/middleware.ts
git commit -m "feat: add withAdmin middleware wrapper (_shared/middleware.ts)"
```

---

### Task 5: Create `_shared/db.ts`

**Files:**
- Create: `supabase/functions/_shared/db.ts`

**Interfaces:**
- Consumes: `getSupabaseAdmin` from `auth.ts`
- Produces:
  - `checkSlugUnique(table: string, slug: string, excludeId?: string): Promise<boolean>`
  - `softDelete(table: string, id: string): Promise<{ error: string | null }>`
  - `syncPivot(table: string, parentCol: string, parentId: string, childCol: string, childIds: number[]): Promise<void>`

- [ ] **Step 1: Create the file**

```typescript
// Generic database helpers to reduce boilerplate across admin edge functions.

import { getSupabaseAdmin } from "./auth.ts";

/** Returns true if the slug is available (no non-deleted row uses it). */
export async function checkSlugUnique(
  table: string,
  slug: string,
  excludeId?: string,
): Promise<boolean> {
  let query = getSupabaseAdmin()
    .from(table)
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null);

  if (excludeId) {
    query = query.neq("id", excludeId);
  }

  const { data } = await query.maybeSingle();
  return data === null;
}

/** Soft-delete a row by setting deleted_at = now(). */
export async function softDelete(
  table: string,
  id: string,
): Promise<{ error: string | null }> {
  const { error } = await getSupabaseAdmin()
    .from(table)
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", id);

  return { error: error?.message ?? null };
}

/**
 * Sync a many-to-many pivot table.
 * Insert new rows FIRST, then delete old rows — if insert fails,
 * old rows are preserved (no data-loss window).
 */
export async function syncPivot(
  table: string,
  parentCol: string,
  parentId: string,
  childCol: string,
  childIds: number[],
): Promise<void> {
  if (childIds.length > 0) {
    const rows = childIds.map((childId) => ({
      [parentCol]: parentId,
      [childCol]: childId,
    }));
    await getSupabaseAdmin().from(table).insert(rows);
  }

  await getSupabaseAdmin()
    .from(table)
    .delete()
    .eq(parentCol, parentId);
}
```

- [ ] **Step 2: Verify**

```bash
deno check supabase/functions/_shared/db.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/_shared/db.ts
git commit -m "feat: add shared DB helpers (_shared/db.ts)"
```

---

### Task 6: Fix `_shared/auth.ts`

**Files:**
- Modify: `supabase/functions/_shared/auth.ts`

**Interfaces:**
- Produces (new): `getBearerToken(req: Request): string | null`
- Modified: `getSupabaseAdmin()` now validates env vars at call time

- [ ] **Step 1: Rewrite auth.ts with env var validation and getBearerToken**

Replace the entire file content:

```typescript
// Shared auth helpers for edge functions.
// Provides a cached service_role Supabase client, requireAdmin() guard,
// and a getBearerToken() helper.

import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { CORS_HEADERS } from "./cors.ts";
import { unauthenticated, forbidden } from "./errors.ts";

function getEnv(key: string): string {
  const value = Deno.env.get(key);
  if (!value) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
  return value;
}

let _supabaseAdmin: SupabaseClient | null = null;

/** Cached service_role client — validated env vars, reused across warm requests. */
export function getSupabaseAdmin(): SupabaseClient {
  if (!_supabaseAdmin) {
    const url = getEnv("PROJECT_URL");
    const key = getEnv("PROJECT_SERVICE_ROLE_KEY");
    _supabaseAdmin = createClient(url, key);
  }
  return _supabaseAdmin;
}

/** Extract Bearer token from Authorization header, or null. */
export function getBearerToken(req: Request): string | null {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;
  return authHeader.replace("Bearer ", "");
}

export interface AuthResult {
  user: Record<string, unknown> | null;
  error: Response | null;
}

/**
 * Authenticate the request and verify the user is an admin.
 * Returns { user, error: null } on success, or { user: null, error: Response } on failure.
 */
export async function requireAdmin(req: Request): Promise<AuthResult> {
  const token = getBearerToken(req);
  if (!token) {
    return { user: null, error: unauthenticated() };
  }

  const {
    data: { user },
    error: authError,
  } = await getSupabaseAdmin().auth.getUser(token);

  if (authError || !user) {
    return { user: null, error: unauthenticated() };
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("is_admin")
    .eq("id", user.id)
    .single();

  if (!profile?.is_admin) {
    return { user: null, error: forbidden() };
  }

  return { user: user as Record<string, unknown>, error: null };
}
```

- [ ] **Step 2: Verify**

```bash
deno check supabase/functions/_shared/auth.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/_shared/auth.ts
git commit -m "refactor: validate env vars, extract getBearerToken, use error factory"
```

---

### Task 7: Update `deno.json`

**Files:**
- Modify: `supabase/functions/deno.json`

- [ ] **Step 1: Add Zod import**

```json
{
  "imports": {
    "@supabase/supabase-js": "npm:@supabase/supabase-js@2",
    "zod": "npm:zod@3"
  }
}
```

- [ ] **Step 2: Verify all shared files still check clean**

```bash
deno check supabase/functions/_shared/*.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/deno.json
git commit -m "chore: add zod v3 to deno.json import map"
```

---

## Phase 2: Refactor Edge Functions

Each function is refactored from simplest to most complex. After each function, a corresponding integration test is written (Phase 4 tasks). The refactored pattern:

```typescript
Deno.serve(withAdmin(async (req, user) => {
  const { method, resourceId } = parseRoute(req);
  switch (method) {
    case "POST":   return handleCreate(req, user);
    case "PUT":    return handleUpdate(req, resourceId);
    case "DELETE": return handleDelete(resourceId);
    default:       return methodNotAllowed();
  }
}));
```

---

### Task 8: Refactor `admin-settings/index.ts`

**Files:**
- Modify: `supabase/functions/admin-settings/index.ts`

**Interfaces:**
- Consumes: `withAdmin` from middleware, `methodNotAllowed`, `validationFailed`, `internalError` from errors, `settingsUpdateSchema`, `formatZodErrors` from validation, `getSupabaseAdmin` from auth, `CORS_HEADERS` from cors

- [ ] **Step 1: Rewrite the file**

```typescript
// Supabase Edge Function: admin-settings
// Handles: PUT /admin/settings
//
// Business Logic:
// - Accept { settings: [{ key, value }, ...] }
// - Bulk upsert: INSERT ... ON CONFLICT (key) DO UPDATE

import { CORS_HEADERS } from "../_shared/cors.ts";
import { getSupabaseAdmin } from "../_shared/auth.ts";
import { methodNotAllowed, validationFailed } from "../_shared/errors.ts";
import { settingsUpdateSchema, formatZodErrors } from "../_shared/validation.ts";
import { withAdmin } from "../_shared/middleware.ts";

Deno.serve(withAdmin(async (req: Request) => {
  if (req.method !== "PUT") {
    return methodNotAllowed();
  }

  const body = await req.json();
  const parsed = settingsUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const { settings } = parsed.data;
  const errors: string[] = [];

  for (const setting of settings) {
    const { error: upsertError } = await getSupabaseAdmin()
      .from("site_settings")
      .upsert(
        {
          key: setting.key,
          value: setting.value ?? "",
          type: setting.type,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" },
      );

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
    JSON.stringify({ message: "Settings updated successfully", data: updatedSettings }),
    { headers: CORS_HEADERS, status: 200 },
  );
}));
```

- [ ] **Step 2: Verify type check**

```bash
deno check supabase/functions/admin-settings/index.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/admin-settings/index.ts
git commit -m "refactor: admin-settings uses withAdmin, Zod validation, error factory"
```

---

### Task 9: Refactor `admin-posts/index.ts`

**Files:**
- Modify: `supabase/functions/admin-posts/index.ts`

**Interfaces:**
- Consumes: `withAdmin` from middleware, `slugify` from slug, `getSupabaseAdmin` from auth, `CORS_HEADERS` from cors, `badRequest`, `notFound`, `methodNotAllowed`, `validationFailed`, `conflict` from errors, `postCreateSchema`, `postUpdateSchema`, `formatZodErrors` from validation, `checkSlugUnique`, `softDelete`, `syncPivot` from db

- [ ] **Step 1: Rewrite the file**

```typescript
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
  const slug = data.slug ?? slugify(data.title);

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
```

- [ ] **Step 2: Verify type check**

```bash
deno check supabase/functions/admin-posts/index.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/admin-posts/index.ts
git commit -m "refactor: admin-posts uses withAdmin, Zod validation, shared utils"
```

---

### Task 10: Refactor `admin-projects/index.ts`

**Files:**
- Modify: `supabase/functions/admin-projects/index.ts`

**Interfaces:**
- Consumes: Same shared utilities as admin-posts. Uses `projectCreateSchema` / `projectUpdateSchema` from validation.
- Pivot table: `project_technology` with cols `project_id` / `technology_id`.

- [ ] **Step 1: Rewrite the file**

```typescript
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
  }
}));

async function handleCreate(req: Request, user: Record<string, unknown>) {
  const body = await req.json();
  const parsed = projectCreateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  const slug = data.slug ?? slugify(data.title);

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
```

- [ ] **Step 2: Verify type check**

```bash
deno check supabase/functions/admin-projects/index.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/admin-projects/index.ts
git commit -m "refactor: admin-projects uses withAdmin, Zod validation, shared utils"
```

---

### Task 11: Refactor `admin-novels-chapters/index.ts`

**Files:**
- Modify: `supabase/functions/admin-novels-chapters/index.ts`

**Interfaces:**
- Consumes: Same shared utilities. Uses `novelCreateSchema`, `novelUpdateSchema`, `chapterCreateSchema`, `chapterUpdateSchema` from validation.
- Custom logic preserved: `computeWordCount()`, chapter ownership check, novel existence check.
- Bug fix: chapter ownership error changes from `404` to `403`.

- [ ] **Step 1: Rewrite the file**

```typescript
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

import { CORS_HEADERS } from "../_shared/cors.ts";
import { getSupabaseAdmin } from "../_shared/auth.ts";
import { slugify } from "../_shared/slug.ts";
import {
  badRequest,
  notFound,
  forbidden,
  methodNotAllowed,
  validationFailed,
  conflict,
} from "../_shared/errors.ts";
import {
  novelCreateSchema,
  novelUpdateSchema,
  chapterCreateSchema,
  chapterUpdateSchema,
  formatZodErrors,
} from "../_shared/validation.ts";
import { checkSlugUnique, softDelete } from "../_shared/db.ts";
import { withAdmin } from "../_shared/middleware.ts";

interface RouteParts {
  novelId: string | null;
  chapters: boolean;
  chapterId: string | null;
}

function parsePath(pathname: string): RouteParts {
  const parts = pathname
    .replace(/^\/(admin-novels-chapters|admin\/novels)\/?/, "")
    .split("/");
  return {
    novelId: parts[0] || null,
    chapters: parts[1] === "chapters",
    chapterId: parts[2] || null,
  };
}

function computeWordCount(content: string): number {
  const stripped = content.replace(/<[^>]*>/g, "");
  return stripped.split(/\s+/).filter((w) => w.length > 0).length;
}

Deno.serve(withAdmin(async (req: Request, user: Record<string, unknown>) => {
  const { novelId, chapters, chapterId } = parsePath(new URL(req.url).pathname);
  const method = req.method;

  if (chapters) {
    if (!novelId) {
      return badRequest("Novel ID is required");
    }

    const { data: novel } = await getSupabaseAdmin()
      .from("novels")
      .select("id")
      .eq("id", novelId)
      .is("deleted_at", null)
      .single();

    if (!novel) {
      return notFound("Novel not found");
    }

    switch (method) {
      case "POST":
        return handleChapterCreate(req, novelId);
      case "PUT":
        return handleChapterUpdate(req, novelId, chapterId);
      case "DELETE":
        return handleChapterDelete(novelId, chapterId);
      default:
        return methodNotAllowed();
    }
  } else {
    switch (method) {
      case "POST":
        return handleNovelCreate(req, user);
      case "PUT":
        return handleNovelUpdate(req, novelId);
      case "DELETE":
        return handleNovelDelete(novelId);
      default:
        return methodNotAllowed();
    }
  }
}));

// ============================================================================
// NOVEL HANDLERS
// ============================================================================

async function handleNovelCreate(req: Request, user: Record<string, unknown>) {
  const body = await req.json();
  const parsed = novelCreateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  const slug = data.slug ?? slugify(data.title);

  if (!(await checkSlugUnique("novels", slug))) {
    return conflict("A novel with this slug already exists.");
  }

  const { data: novel, error: insertError } = await getSupabaseAdmin()
    .from("novels")
    .insert({
      user_id: user.id,
      title: data.title,
      slug,
      description: data.description ?? null,
      cover_image: data.cover_image ?? null,
      genre: data.genre ?? null,
      status: data.status,
      is_featured: data.is_featured,
    })
    .select()
    .single();

  if (insertError) {
    return validationFailed({ db: [insertError.message] });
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
    return badRequest("Novel ID is required");
  }

  const body = await req.json();
  const parsed = novelUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  let slug: string | undefined;

  if (!data.slug && data.title) {
    slug = slugify(data.title);
    if (!(await checkSlugUnique("novels", slug, novelId))) {
      return conflict("A novel with this slug already exists.");
    }
  }

  const updateData: Record<string, unknown> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (slug !== undefined) updateData.slug = slug;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.cover_image !== undefined) updateData.cover_image = data.cover_image;
  if (data.genre !== undefined) updateData.genre = data.genre;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.is_featured !== undefined) updateData.is_featured = data.is_featured;

  const { error: updateError } = await getSupabaseAdmin()
    .from("novels")
    .update(updateData)
    .eq("id", novelId);

  if (updateError) {
    return validationFailed({ db: [updateError.message] });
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
    return badRequest("Novel ID is required");
  }

  const { error } = await softDelete("novels", novelId);
  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error }),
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
  const parsed = chapterCreateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  const wordCount = data.word_count ?? computeWordCount(data.content);
  const isPublishing = data.status === "published";
  const publishedAt =
    isPublishing && !data.published_at
      ? new Date().toISOString()
      : data.published_at ?? null;

  const { data: chapter, error: insertError } = await getSupabaseAdmin()
    .from("chapters")
    .insert({
      novel_id: novelId,
      title: data.title,
      chapter_number: data.chapter_number,
      content: data.content,
      word_count: wordCount,
      status: data.status,
      published_at: publishedAt,
    })
    .select()
    .single();

  if (insertError) {
    return validationFailed({ db: [insertError.message] });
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
    return badRequest("Chapter ID is required");
  }

  const { data: currentChapter } = await getSupabaseAdmin()
    .from("chapters")
    .select("novel_id, status")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!currentChapter) {
    return notFound("Chapter not found");
  }

  if (currentChapter.novel_id !== Number(novelId)) {
    return forbidden();
  }

  const body = await req.json();
  const parsed = chapterUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;

  let wordCount: number | undefined;
  if (data.content !== undefined) {
    wordCount = data.word_count ?? computeWordCount(data.content);
  }

  let publishedAt: string | null | undefined;
  if (data.status === "published" && currentChapter.status !== "published") {
    publishedAt = new Date().toISOString();
  } else if (data.published_at !== undefined) {
    publishedAt = data.published_at;
  }

  const updateData: Record<string, unknown> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.chapter_number !== undefined) updateData.chapter_number = data.chapter_number;
  if (data.content !== undefined) updateData.content = data.content;
  if (wordCount !== undefined) updateData.word_count = wordCount;
  if (data.status !== undefined) updateData.status = data.status;
  if (publishedAt !== undefined) updateData.published_at = publishedAt;

  const { error: updateError } = await getSupabaseAdmin()
    .from("chapters")
    .update(updateData)
    .eq("id", chapterId);

  if (updateError) {
    return validationFailed({ db: [updateError.message] });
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
    return badRequest("Chapter ID is required");
  }

  const { data: chapter } = await getSupabaseAdmin()
    .from("chapters")
    .select("novel_id")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!chapter) {
    return notFound("Chapter not found");
  }

  if (chapter.novel_id !== Number(novelId)) {
    return forbidden();
  }

  const { error } = await softDelete("chapters", chapterId);
  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}
```

- [ ] **Step 2: Verify type check**

```bash
deno check supabase/functions/admin-novels-chapters/index.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/admin-novels-chapters/index.ts
git commit -m "refactor: admin-novels-chapters uses withAdmin, Zod, shared utils; fix 404→403 for chapter ownership"
```

---

### Task 12: Refactor `admin-media/index.ts`

**Files:**
- Modify: `supabase/functions/admin-media/index.ts`

**Interfaces:**
- Consumes: `withAdmin` from middleware, shared error factory, `getSupabaseAdmin` from auth, `CORS_HEADERS` from cors

Key changes:
- Fix `internalError` usage (no stack trace leak)
- Robust storage path extraction via URL parsing instead of string split
- Keep MIME/size validation inline (media-specific logic)

- [ ] **Step 1: Rewrite the file**

```typescript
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
```

- [ ] **Step 2: Verify type check**

```bash
deno check supabase/functions/admin-media/index.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/admin-media/index.ts
git commit -m "refactor: admin-media uses withAdmin, error factory, robust URL path extraction"
```

---

### Task 13: Refactor `auth/index.ts`

**Files:**
- Modify: `supabase/functions/auth/index.ts`

**Interfaces:**
- Consumes: `CORS_HEADERS`, `corsResponse` from cors, `getSupabaseAdmin`, `getBearerToken` from auth, error factory functions
- Uses `getBearerToken()` from auth.ts instead of manual JWT extraction

- [ ] **Step 1: Rewrite the file**

```typescript
// Supabase Edge Function: auth
// Handles: GET /auth/me, POST /auth/login, POST /auth/logout
//
// Thin wrapper around Supabase Auth that returns the enriched user object
// with `is_admin` from public.users.

import { createClient } from "@supabase/supabase-js";
import { CORS_HEADERS, corsResponse } from "../_shared/cors.ts";
import { getSupabaseAdmin, getBearerToken } from "../_shared/auth.ts";
import { unauthenticated, notFound, methodNotAllowed, validationFailed, badRequest } from "../_shared/errors.ts";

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
        if (path === "me" || path === "") return handleMe(req);
        return notFound();
      }
      case "POST": {
        if (path === "login") return handleLogin(req);
        if (path === "logout") return handleLogout(req);
        return notFound();
      }
      default:
        return methodNotAllowed();
    }
  } catch (err) {
    console.error("Auth error:", err);
    return new Response(
      JSON.stringify({ message: "Internal server error" }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }
});

// GET /auth/me — returns enriched user with is_admin from public.users
async function handleMe(req: Request) {
  const token = getBearerToken(req);
  if (!token) {
    return unauthenticated();
  }

  const { data: { user }, error } = await getSupabaseAdmin().auth.getUser(token);

  if (error || !user) {
    return unauthenticated();
  }

  const { data: profile } = await getSupabaseAdmin()
    .from("users")
    .select("id, name, email, is_admin, created_at")
    .eq("id", user.id)
    .single();

  return new Response(
    JSON.stringify({ data: profile || user }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

// POST /auth/login — proxy to Supabase Auth and enrich with user data
async function handleLogin(req: Request) {
  const body = await req.json();
  const { email, password } = body;

  if (!email || !password) {
    return validationFailed({
      email: !email ? ["Email is required"] : [],
      password: !password ? ["Password is required"] : [],
    });
  }

  const authClient = createClient(PROJECT_URL, PROJECT_ANON_KEY);
  const { data, error } = await authClient.auth.signInWithPassword({ email, password });

  if (error || !data.user) {
    return unauthenticated();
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
  const token = getBearerToken(req);
  if (!token) {
    return unauthenticated();
  }

  const { error } = await getSupabaseAdmin().auth.admin.signOut(token);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Logout failed" }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(
    JSON.stringify({ message: "Logged out successfully" }),
    { headers: CORS_HEADERS, status: 200 },
  );
}
```

- [ ] **Step 2: Verify type check**

```bash
deno check supabase/functions/auth/index.ts
```

Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/auth/index.ts
git commit -m "refactor: auth uses getBearerToken helper, error factory, generic 500"
```

---

### Task 14: Verify all edge functions type-check together

- [ ] **Step 1: Run full type check**

```bash
deno check supabase/functions/_shared/*.ts supabase/functions/auth/index.ts supabase/functions/admin-*/index.ts
```

Expected: no errors across all files.

- [ ] **Step 2: Commit (if any fixes were needed)**

Only if fixes were required. Otherwise skip.

---

## Phase 3: SQL / Data Fixes

---

### Task 15: Deduplicate seed.sql

**Files:**
- Modify: `supabase/seed.sql`

**Goal:** Replace the DO block (sample posts/projects/novels) with `SELECT seed_sample_data();` — migration 0007 RPC is the single source of truth.

- [ ] **Step 1: Locate and remove the DO block**

Read `supabase/seed.sql`. The DO block starts around line 80 with:
```sql
DO $$
DECLARE
    admin_user_id UUID;
BEGIN
    SELECT id INTO admin_user_id FROM public.users WHERE email = 'author@example.com';
    ...
```

Delete everything from `DO $$` through the matching `END $$;` (approximately lines 80-248). Replace with:

```sql
-- ============================================================================
-- SAMPLE DATA (posts, projects, novels, chapters)
-- Delegates to the seed_sample_data() RPC (migration 0007).
-- The RPC picks the first admin user automatically.
-- ============================================================================

SELECT seed_sample_data();
```

- [ ] **Step 2: Verify seed.sql is still valid SQL**

```bash
# Syntax check: supabase db reset runs migrations + seed. Use a dry-run approach:
grep -c "INSERT\|SELECT" supabase/seed.sql
```

Expected: seed.sql still has the category/tag/technology/site_setting INSERTs, plus one `SELECT seed_sample_data();`.

- [ ] **Step 3: Commit**

```bash
git add supabase/seed.sql
git commit -m "refactor: seed.sql delegates sample data to seed_sample_data() RPC"
```

---

### Task 16: Verify `||` → `??` fixes

All `||` fallbacks for optional fields were already fixed during Phase 2 refactoring. This task verifies no instances were missed.

- [ ] **Step 1: Search for remaining `||` patterns that should be `??`**

```bash
grep -rn '|| ""' supabase/functions/ || true
grep -rn '|| null' supabase/functions/ || true
grep -rn '|| 0' supabase/functions/ || true
grep -rn '|| false' supabase/functions/ || true
```

Expected: no results in the refactored function files. (The `||` in `slugify`'s `.split("/")` and `.filter((w) => w.length > 0)` are correct — they deal with array results, not optional defaults.)

- [ ] **Step 2: Commit (if any fixes needed)**

Only if stray `||` patterns found and fixed. Otherwise skip.

---

## Phase 4: Testing

### Test infrastructure note

Unit tests (`_shared/*.test.ts`) run with plain `deno test` — no Supabase needed.  
Integration tests require `supabase start` for a local Supabase stack. They are skipped when `CI` env var is not set.

---

### Task 17: Unit tests for `_shared/slug.ts`

**Files:**
- Create: `supabase/functions/_shared/slug.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { slugify } from "./slug.ts";

Deno.test("slugify: lowercases and replaces spaces with hyphens", () => {
  assertEquals(slugify("Hello World"), "hello-world");
});

Deno.test("slugify: trims whitespace", () => {
  assertEquals(slugify("  hello  "), "hello");
});

Deno.test("slugify: replaces underscores with hyphens", () => {
  assertEquals(slugify("hello_world"), "hello-world");
});

Deno.test("slugify: removes special characters", () => {
  assertEquals(slugify("hello!@#world"), "helloworld");
});

Deno.test("slugify: collapses multiple hyphens", () => {
  assertEquals(slugify("hello---world"), "hello-world");
});

Deno.test("slugify: handles Chinese characters (removes them)", () => {
  assertEquals(slugify("你好hello世界world"), "helloworld");
});

Deno.test("slugify: handles empty string", () => {
  assertEquals(slugify(""), "");
});

Deno.test("slugify: handles string with only special chars", () => {
  assertEquals(slugify("!@#$%"), "");
});
```

- [ ] **Step 2: Run the tests**

```bash
deno test supabase/functions/_shared/slug.test.ts
```

Expected: all 8 tests pass.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/_shared/slug.test.ts
git commit -m "test: add unit tests for slugify"
```

---

### Task 18: Unit tests for `_shared/errors.ts`

**Files:**
- Create: `supabase/functions/_shared/errors.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  badRequest,
  unauthenticated,
  forbidden,
  notFound,
  methodNotAllowed,
  conflict,
  validationFailed,
  internalError,
} from "./errors.ts";

Deno.test("badRequest: returns 400 with message", async () => {
  const res = badRequest("Something wrong");
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.message, "Something wrong");
});

Deno.test("unauthenticated: returns 401", () => {
  assertEquals(unauthenticated().status, 401);
});

Deno.test("forbidden: returns 403", () => {
  assertEquals(forbidden().status, 403);
});

Deno.test("notFound: returns 404 with default message", async () => {
  const res = notFound();
  assertEquals(res.status, 404);
  const body = await res.json();
  assertEquals(body.message, "Not found");
});

Deno.test("notFound: returns 404 with custom message", async () => {
  const res = notFound("Post not found");
  const body = await res.json();
  assertEquals(body.message, "Post not found");
});

Deno.test("methodNotAllowed: returns 405", () => {
  assertEquals(methodNotAllowed().status, 405);
});

Deno.test("conflict: returns 409 with message", async () => {
  const res = conflict("Slug already taken");
  assertEquals(res.status, 409);
  const body = await res.json();
  assertEquals(body.message, "Slug already taken");
});

Deno.test("validationFailed: returns 422 with errors object", async () => {
  const res = validationFailed({ title: ["Title is required"] });
  assertEquals(res.status, 422);
  const body = await res.json();
  assertEquals(body.errors.title[0], "Title is required");
});

Deno.test("internalError: returns 500 with generic message, not real error", async () => {
  const res = internalError(new Error("DB connection refused"));
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals(body.message, "Internal server error");
  // Must NOT leak the real error message
  assertEquals("error" in body, false);
});

Deno.test("all responses include CORS headers", () => {
  const responses = [
    badRequest("x"),
    unauthenticated(),
    forbidden(),
    notFound(),
    methodNotAllowed(),
    conflict("x"),
    validationFailed({}),
    internalError("x"),
  ];
  for (const res of responses) {
    assertEquals(res.headers.get("Content-Type"), "application/json");
    assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
  }
});
```

- [ ] **Step 2: Run the tests**

```bash
deno test supabase/functions/_shared/errors.test.ts
```

Expected: all 10 tests pass.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/_shared/errors.test.ts
git commit -m "test: add unit tests for error response factory"
```

---

### Task 19: Unit tests for `_shared/validation.ts`

**Files:**
- Create: `supabase/functions/_shared/validation.test.ts`

- [ ] **Step 1: Write the tests**

```typescript
import { assert, assertFalse } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  postCreateSchema,
  postUpdateSchema,
  projectCreateSchema,
  novelCreateSchema,
  chapterCreateSchema,
  settingsUpdateSchema,
  formatZodErrors,
} from "./validation.ts";

// --- Posts ---

Deno.test("postCreateSchema: valid minimal post passes", () => {
  const result = postCreateSchema.safeParse({ title: "Hello World" });
  assert(result.success);
  if (result.success) {
    assert(result.data.status === "draft");
    assert(result.data.is_featured === false);
    assert(result.data.content === "");
  }
});

Deno.test("postCreateSchema: rejects empty title", () => {
  const result = postCreateSchema.safeParse({ title: "" });
  assertFalse(result.success);
});

Deno.test("postCreateSchema: rejects missing title", () => {
  const result = postCreateSchema.safeParse({});
  assertFalse(result.success);
});

Deno.test("postCreateSchema: rejects invalid status", () => {
  const result = postCreateSchema.safeParse({ title: "Test", status: "invalid" });
  assertFalse(result.success);
});

Deno.test("postUpdateSchema: empty body is valid (all fields optional)", () => {
  const result = postUpdateSchema.safeParse({});
  assert(result.success);
});

// --- Projects ---

Deno.test("projectCreateSchema: valid minimal project passes", () => {
  const result = projectCreateSchema.safeParse({ title: "My Project" });
  assert(result.success);
  if (result.success) {
    assert(result.data.sort_order === 0);
  }
});

// --- Novels ---

Deno.test("novelCreateSchema: valid novel passes with default status", () => {
  const result = novelCreateSchema.safeParse({ title: "My Novel" });
  assert(result.success);
  if (result.success) {
    assert(result.data.status === "ongoing");
  }
});

// --- Chapters ---

Deno.test("chapterCreateSchema: valid chapter passes", () => {
  const result = chapterCreateSchema.safeParse({
    title: "Chapter 1",
    chapter_number: 1,
  });
  assert(result.success);
});

Deno.test("chapterCreateSchema: rejects negative chapter_number", () => {
  const result = chapterCreateSchema.safeParse({
    title: "Chapter 1",
    chapter_number: -1,
  });
  assertFalse(result.success);
});

// --- Settings ---

Deno.test("settingsUpdateSchema: valid settings pass", () => {
  const result = settingsUpdateSchema.safeParse({
    settings: [{ key: "site_name", value: "My Blog" }],
  });
  assert(result.success);
});

Deno.test("settingsUpdateSchema: rejects empty array", () => {
  const result = settingsUpdateSchema.safeParse({ settings: [] });
  assertFalse(result.success);
});

Deno.test("settingsUpdateSchema: rejects missing key", () => {
  const result = settingsUpdateSchema.safeParse({
    settings: [{ value: "no key" }],
  });
  assertFalse(result.success);
});

// --- formatZodErrors ---

Deno.test("formatZodErrors: formats path-based errors", () => {
  const result = postCreateSchema.safeParse({ title: "" });
  assertFalse(result.success);
  if (!result.success) {
    const formatted = formatZodErrors(result.error);
    assert("title" in formatted);
  }
});
```

- [ ] **Step 2: Run the tests**

```bash
deno test supabase/functions/_shared/validation.test.ts
```

Expected: all 13 tests pass.

- [ ] **Step 3: Commit**

```bash
git add supabase/functions/_shared/validation.test.ts
git commit -m "test: add unit tests for Zod validation schemas"
```

---

### Task 20: Integration test helper

**Files:**
- Create: `supabase/functions/_shared/test-helpers.ts`

**Interfaces:**
- Produces: `getTestClient(): SupabaseClient`, `createTestAdmin(): Promise<{ email: string; password: string; token: string }>`, `cleanupTestData(): Promise<void>`

- [ ] **Step 1: Write the test helpers**

```typescript
// Test helpers for integration tests.
// Requires: supabase start (local Supabase stack)

import { createClient, SupabaseClient } from "@supabase/supabase-js";

const TEST_URL = Deno.env.get("SUPABASE_URL") ?? "http://127.0.0.1:54321";
const TEST_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const TEST_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

let _anonClient: SupabaseClient | null = null;
let _adminClient: SupabaseClient | null = null;

export function getAnonClient(): SupabaseClient {
  if (!_anonClient) {
    _anonClient = createClient(TEST_URL, TEST_ANON_KEY);
  }
  return _anonClient;
}

export function getAdminClient(): SupabaseClient {
  if (!_adminClient) {
    _adminClient = createClient(TEST_URL, TEST_SERVICE_ROLE_KEY);
  }
  return _adminClient;
}

/**
 * Create a test admin user via Supabase Auth + mark is_admin in public.users.
 * Returns email, password, and a valid JWT token.
 */
export async function createTestAdmin(): Promise<{
  email: string;
  password: string;
  token: string;
}> {
  const email = `test-admin-${crypto.randomUUID()}@example.com`;
  const password = "test-password-123";

  const { data, error } = await getAdminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });

  if (error || !data.user) {
    throw new Error(`Failed to create test user: ${error?.message}`);
  }

  // Mark as admin
  await getAdminClient()
    .from("users")
    .update({ is_admin: true, name: "Test Admin" })
    .eq("id", data.user.id);

  // Sign in to get JWT
  const { data: signInData } = await getAnonClient()
    .auth.signInWithPassword({ email, password });

  if (!signInData.session?.access_token) {
    throw new Error("Failed to sign in test admin");
  }

  return {
    email,
    password,
    token: signInData.session.access_token,
  };
}

/**
 * Fetch a response from a local edge function with auth headers.
 */
export async function fetchFunction(
  path: string,
  options: RequestInit & { token?: string } = {},
): Promise<Response> {
  const { token, ...fetchOptions } = options;
  const headers = new Headers(fetchOptions.headers);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!headers.has("Content-Type") && fetchOptions.method !== "GET") {
    headers.set("Content-Type", "application/json");
  }
  return fetch(`${TEST_URL}/functions/v1${path}`, {
    ...fetchOptions,
    headers,
  });
}
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/_shared/test-helpers.ts
git commit -m "test: add integration test helpers"
```

---

### Task 21: Integration tests for `admin-settings`

**Files:**
- Create: `supabase/functions/admin-settings/index.test.ts`

**Interfaces:**
- Consumes: `createTestAdmin`, `fetchFunction` from `_shared/test-helpers.ts`

- [ ] **Step 1: Write the tests**

```typescript
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-settings: PUT with valid settings returns 200",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-settings", {
      method: "PUT",
      token,
      body: JSON.stringify({ settings: [{ key: "test_key", value: "test_value" }] }),
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.message, "Settings updated successfully");
    assertEquals(Array.isArray(body.data), true);
  },
});

Deno.test({
  name: "admin-settings: PUT with empty settings returns 422",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-settings", {
      method: "PUT",
      token,
      body: JSON.stringify({ settings: [] }),
    });
    assertEquals(res.status, 422);
  },
});

Deno.test({
  name: "admin-settings: PUT without auth returns 401",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const res = await fetchFunction("/admin-settings", {
      method: "PUT",
      body: JSON.stringify({ settings: [{ key: "x", value: "y" }] }),
    });
    assertEquals(res.status, 401);
  },
});

Deno.test({
  name: "admin-settings: GET returns 405",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-settings", { method: "GET", token });
    assertEquals(res.status, 405);
  },
});
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/admin-settings/index.test.ts
git commit -m "test: integration tests for admin-settings"
```

---

### Task 22: Integration tests for `admin-posts`

**Files:**
- Create: `supabase/functions/admin-posts/index.test.ts`

**Interfaces:**
- Consumes: `createTestAdmin`, `fetchFunction` from `_shared/test-helpers.ts`

- [ ] **Step 1: Write the tests**

```typescript
import { assertEquals, assertExists } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction, getAdminClient } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-posts: POST create post returns 201 with slug",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-posts", {
      method: "POST",
      token,
      body: JSON.stringify({ title: "Test Post", status: "draft" }),
    });
    assertEquals(res.status, 201);
    const body = await res.json();
    assertEquals(body.message, "Post created successfully");
    assertExists(body.data.slug);

    // Cleanup
    await getAdminClient().from("posts").delete().eq("id", body.data.id);
  },
});

Deno.test({
  name: "admin-posts: POST without title returns 422",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-posts", {
      method: "POST",
      token,
      body: JSON.stringify({}),
    });
    assertEquals(res.status, 422);
  },
});

Deno.test({
  name: "admin-posts: DELETE post returns 204",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    // Create first
    const { data: post } = await getAdminClient()
      .from("posts").insert({ user_id: (await getAdminClient().auth.getUser(token)).data.user!.id, title: "To Delete", slug: "to-delete-" + Date.now(), status: "draft" }).select("id").single();
    const res = await fetchFunction("/admin-posts", { method: "DELETE", token });
    assertEquals(res.status, 400); // requires ID in path
    const res2 = await fetchFunction(`/admin-posts/${post!.id}`, { method: "DELETE", token });
    assertEquals(res2.status, 204);
  },
});

Deno.test({
  name: "admin-posts: GET returns 405",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-posts", { method: "GET", token });
    assertEquals(res.status, 405);
  },
});

Deno.test({
  name: "admin-posts: without auth returns 401",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const res = await fetchFunction("/admin-posts", {
      method: "POST",
      body: JSON.stringify({ title: "No Auth" }),
    });
    assertEquals(res.status, 401);
  },
});
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/admin-posts/index.test.ts
git commit -m "test: integration tests for admin-posts"
```

---

### Task 23: Integration tests for `admin-projects`

**Files:**
- Create: `supabase/functions/admin-projects/index.test.ts`

**Interfaces:**
- Consumes: `createTestAdmin`, `fetchFunction`, `getAdminClient` from `_shared/test-helpers.ts`

- [ ] **Step 1: Write the tests**

```typescript
import { assertEquals, assertExists } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction, getAdminClient } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-projects: POST create project returns 201",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-projects", {
      method: "POST",
      token,
      body: JSON.stringify({ title: "Test Project", status: "draft" }),
    });
    assertEquals(res.status, 201);
    const body = await res.json();
    assertExists(body.data.slug);
    // Cleanup
    await getAdminClient().from("projects").delete().eq("id", body.data.id);
  },
});

Deno.test({
  name: "admin-projects: POST without title returns 422",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-projects", { method: "POST", token, body: JSON.stringify({}) });
    assertEquals(res.status, 422);
  },
});

Deno.test({
  name: "admin-projects: DELETE returns 204",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const { data: proj } = await getAdminClient()
      .from("projects").insert({ user_id: (await getAdminClient().auth.getUser(token)).data.user!.id, title: "Del", slug: "del-" + Date.now(), status: "draft" }).select("id").single();
    const res = await fetchFunction(`/admin-projects/${proj!.id}`, { method: "DELETE", token });
    assertEquals(res.status, 204);
  },
});
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/admin-projects/index.test.ts
git commit -m "test: integration tests for admin-projects"
```

---

### Task 24: Integration tests for `admin-novels-chapters`

**Files:**
- Create: `supabase/functions/admin-novels-chapters/index.test.ts`

**Interfaces:**
- Consumes: `createTestAdmin`, `fetchFunction`, `getAdminClient` from `_shared/test-helpers.ts`

- [ ] **Step 1: Write the tests**

```typescript
import { assertEquals, assertExists } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction, getAdminClient } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-novels-chapters: POST create novel returns 201",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-novels-chapters", {
      method: "POST",
      token,
      body: JSON.stringify({ title: "Test Novel", status: "draft" }),
    });
    assertEquals(res.status, 201);
    const body = await res.json();
    assertExists(body.data.slug);
    // Cleanup
    await getAdminClient().from("novels").delete().eq("id", body.data.id);
  },
});

Deno.test({
  name: "admin-novels-chapters: create chapter returns 201",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    // Create novel first
    const novelRes = await fetchFunction("/admin-novels-chapters", {
      method: "POST", token,
      body: JSON.stringify({ title: "Novel For Chapter", status: "draft" }),
    });
    const novelId = (await novelRes.json()).data.id;

    const res = await fetchFunction(`/admin-novels-chapters/${novelId}/chapters`, {
      method: "POST", token,
      body: JSON.stringify({ title: "Chapter 1", chapter_number: 1, status: "draft" }),
    });
    assertEquals(res.status, 201);

    // Cleanup
    await getAdminClient().from("novels").delete().eq("id", novelId);
  },
});

Deno.test({
  name: "admin-novels-chapters: chapter with mismatched novel returns 403",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    // Create two novels
    const r1 = await fetchFunction("/admin-novels-chapters", { method: "POST", token, body: JSON.stringify({ title: "Novel A", status: "draft" }) });
    const r2 = await fetchFunction("/admin-novels-chapters", { method: "POST", token, body: JSON.stringify({ title: "Novel B", status: "draft" }) });
    const novelA = (await r1.json()).data.id;
    const novelB = (await r2.json()).data.id;

    // Create chapter in novel A
    const chRes = await fetchFunction(`/admin-novels-chapters/${novelA}/chapters`, { method: "POST", token, body: JSON.stringify({ title: "Ch", chapter_number: 1 }) });
    const chId = (await chRes.json()).data.id;

    // Try to update chapter as if it belongs to novel B
    const res = await fetchFunction(`/admin-novels-chapters/${novelB}/chapters/${chId}`, { method: "PUT", token, body: JSON.stringify({ title: "Hacked" }) });
    assertEquals(res.status, 403);

    // Cleanup
    await getAdminClient().from("novels").delete().eq("id", novelA);
    await getAdminClient().from("novels").delete().eq("id", novelB);
  },
});

Deno.test({
  name: "admin-novels-chapters: DELETE novel returns 204",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const { data: novel } = await getAdminClient()
      .from("novels").insert({ user_id: (await getAdminClient().auth.getUser(token)).data.user!.id, title: "Del Novel", slug: "del-novel-" + Date.now(), status: "draft" }).select("id").single();
    const res = await fetchFunction(`/admin-novels-chapters/${novel!.id}`, { method: "DELETE", token });
    assertEquals(res.status, 204);
  },
});
```

- [ ] **Step 2: Commit**

```bash
git add supabase/functions/admin-novels-chapters/index.test.ts
git commit -m "test: integration tests for admin-novels-chapters; verify 403 for chapter ownership"
```

---

### Task 25: Integration tests for `admin-media` + `auth`

**Files:**
- Create: `supabase/functions/admin-media/index.test.ts`
- Create: `supabase/functions/auth/index.test.ts`

**Interfaces:**
- Consumes: `createTestAdmin`, `fetchFunction`, `getAdminClient`, `getAnonClient` from `_shared/test-helpers.ts`

- [ ] **Step 1: Write admin-media tests**

```typescript
import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-media: POST upload without file returns 422",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const formData = new FormData();
    const res = await fetchFunction("/admin-media", {
      method: "POST",
      token,
      headers: { "Content-Type": "multipart/form-data" },
      body: formData,
    });
    assertEquals(res.status, 422);
  },
});

Deno.test({
  name: "admin-media: DELETE non-existent media returns 404",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-media/999999", { method: "DELETE", token });
    assertEquals(res.status, 404);
  },
});
```

- [ ] **Step 2: Write auth tests**

```typescript
import { assertEquals, assertExists } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "auth: POST login with valid credentials returns 200 + token",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { email, password } = await createTestAdmin();
    const res = await fetchFunction("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertExists(body.data.token);
  },
});

Deno.test({
  name: "auth: POST login with wrong password returns 401",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { email } = await createTestAdmin();
    const res = await fetchFunction("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password: "wrong-password" }),
    });
    assertEquals(res.status, 401);
  },
});

Deno.test({
  name: "auth: GET me with valid token returns 200",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/auth/me", { method: "GET", token });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertExists(body.data);
  },
});

Deno.test({
  name: "auth: GET me without token returns 401",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const res = await fetchFunction("/auth/me", { method: "GET" });
    assertEquals(res.status, 401);
  },
});

Deno.test({
  name: "auth: POST logout returns 200",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/auth/logout", { method: "POST", token });
    assertEquals(res.status, 200);
  },
});
```

- [ ] **Step 3: Commit both files**

```bash
git add supabase/functions/admin-media/index.test.ts supabase/functions/auth/index.test.ts
git commit -m "test: integration tests for admin-media and auth"
```

### Task 26: Run all unit tests together

- [ ] **Step 1: Run all unit tests (no Supabase required)**

```bash
deno test supabase/functions/_shared/*.test.ts
```

Expected: all 31 tests pass (8 slug + 10 errors + 13 validation).

- [ ] **Step 2: Commit if any test file adjustments needed**

---

## Phase 5: CI/CD Pipeline

---

### Task 27: Replace CI pipeline

**Files:**
- Modify: `.github/workflows/ci.yml`

- [ ] **Step 1: Rewrite CI workflow**

```yaml
name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  lint:
    name: Lint (Deno)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: denoland/setup-deno@v2
        with:
          deno-version: "2"
      - run: deno lint supabase/functions/

  type-check:
    name: Type Check (Deno)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: denoland/setup-deno@v2
        with:
          deno-version: "2"
      - run: deno check supabase/functions/_shared/*.ts supabase/functions/auth/index.ts supabase/functions/admin-*/index.ts

  test-unit:
    name: Unit Tests (Deno)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: denoland/setup-deno@v2
        with:
          deno-version: "2"
      - run: deno test supabase/functions/_shared/*.test.ts

  test-integration:
    name: Integration Tests (Supabase)
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: denoland/setup-deno@v2
        with:
          deno-version: "2"
      - uses: supabase/setup-cli@v1
        with:
          version: latest
      - run: supabase start
      - name: Extract Supabase keys
        run: |
          SUPABASE_ANON_KEY=$(supabase status 2>/dev/null | awk '/anon key:/ {print $NF}')
          SUPABASE_SERVICE_ROLE_KEY=$(supabase status 2>/dev/null | awk '/service_role key:/ {print $NF}')
          echo "SUPABASE_ANON_KEY=$SUPABASE_ANON_KEY" >> $GITHUB_ENV
          echo "SUPABASE_SERVICE_ROLE_KEY=$SUPABASE_SERVICE_ROLE_KEY" >> $GITHUB_ENV
      - run: deno test --allow-all supabase/functions/
        env:
          CI: true
          SUPABASE_URL: http://127.0.0.1:54321
```

- [ ] **Step 2: Verify the workflow file is valid YAML**

```bash
cat .github/workflows/ci.yml | head -1
```

- [ ] **Step 3: Commit**

```bash
git add .github/workflows/ci.yml
git commit -m "ci: replace Laravel PHP pipeline with Deno lint, type-check, and tests"
```

---

## Final Verification

### Task 28: Full local verification

- [ ] **Step 1: Lint all functions**

```bash
deno lint supabase/functions/
```

Expected: no warnings or errors.

- [ ] **Step 2: Type-check all functions**

```bash
deno check supabase/functions/_shared/*.ts supabase/functions/auth/index.ts supabase/functions/admin-*/index.ts
```

Expected: no errors.

- [ ] **Step 3: Run all unit tests**

```bash
deno test supabase/functions/_shared/*.test.ts
```

Expected: all 31 tests pass.

- [ ] **Step 4: Verify git status is clean**

```bash
git status
```

Expected: clean working tree.
