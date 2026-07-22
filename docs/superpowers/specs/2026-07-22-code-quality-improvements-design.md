# Code Quality Improvements — Design Spec

**Date:** 2026-07-22
**Status:** Approved
**Author:** SHU LAP LAI

## Overview

Comprehensive code quality improvement across the Supabase/Deno backend. Eliminates code duplication, standardizes error handling, adds input validation with Zod, introduces integration tests, and replaces the broken Laravel CI pipeline with Deno-native tooling.

## Phase 1: Shared Utilities Foundation

### New files under `supabase/functions/_shared/`

**`slug.ts`** — Single `slugify()` function extracted from 3 duplicate copies in admin-posts, admin-projects, and admin-novels-chapters. Identical logic preserved.

**`errors.ts`** — Semantic error response factory. Each function returns a `Response` with correct HTTP status and JSON body:
- `badRequest(msg)` → 400
- `unauthenticated()` → 401
- `forbidden()` → 403
- `notFound(msg)` → 404
- `methodNotAllowed()` → 405
- `conflict(msg)` → 409
- `validationFailed(errors)` → 422
- `internalError(err)` → 500 (logs real error via `console.error`, returns generic "Internal server error" to client)

**`validation.ts`** — Zod schemas for all admin write endpoints:
- `postCreateSchema` / `postUpdateSchema`
- `projectCreateSchema` / `projectUpdateSchema`
- `novelCreateSchema` / `novelUpdateSchema`
- `chapterCreateSchema` / `chapterUpdateSchema`
- `settingsUpdateSchema`

Each schema defines required fields, type coercion, and string length limits. Uses `??` semantics (not `||`) for optional fields with defaults.

**`middleware.ts`** — `withAdmin(handler)` wrapper function that:
1. Handles OPTIONS preflight → `corsResponse()`
2. Calls `requireAdmin(req)` → returns error Response on auth failure
3. Wraps handler in try/catch → logs error, returns generic 500
4. Returns the handler's Response directly on success

Signature: `withAdmin(fn: (req: Request, user: Record<string, unknown>) => Promise<Response>) => (req: Request) => Promise<Response>`

**`db.ts`** — Generic database helpers to reduce boilerplate:
- `checkSlugUnique(table: string, slug: string, excludeId?: string)` — returns `true` if slug is available
- `softDelete(table: string, id: string)` — sets `deleted_at = now()`, returns error or null
- `syncPivot(table: string, parentCol: string, parentId: string, childCol: string, childIds: number[])` — delete-all then insert (with reversed order: insert first, then delete old rows on success, to reduce data loss risk)

### Modified files

**`auth.ts`** — Replace `!` non-null assertions with startup validation. Extract JWT extraction (`getBearerToken(req)`) as a shared helper for both `requireAdmin()` and the auth function's `handleMe`/`handleLogout`.

**`deno.json`** — Add `"zod": "npm:zod@3"` to imports.

## Phase 2: Refactor Edge Functions

Each function is refactored to use `withAdmin()`, shared `slugify()`, Zod validation, and semantic error responses. The refactored structure:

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

### Per-function changes

| Function | Before | After | Key changes |
|----------|--------|-------|-------------|
| admin-posts | 231 lines | ~120 lines | Use all shared utils, Zod validation, `??` fixes |
| admin-projects | 214 lines | ~110 lines | Same pattern as posts, shared pivot sync |
| admin-novels-chapters | 392 lines | ~200 lines | Novel CRUD uses shared helpers, chapter handlers keep custom logic (wordCount, ownership), fix 404→403 for chapter ownership |
| admin-media | 184 lines | ~140 lines | Extract MIME/size config, robust URL parsing for storage path |
| admin-settings | 87 lines | ~60 lines | Zod validation, shared error factory |
| auth | 130 lines | ~100 lines | Extract JWT helper, shared error responses |

### Bug fixes included

- `||` → `??` for all optional field defaults (empty string `""` no longer triggers fallback)
- Chapter ownership error: `404 Not Found` → `403 Forbidden` when chapter belongs to a different novel
- DB constraint violations: `422` → `409 Conflict` for unique slug conflicts
- Generic 500 messages (no internal stack traces leaked to client)

## Phase 3: SQL / Data Fixes

### seed.sql deduplication

**Chosen approach:** seed.sql calls `SELECT seed_sample_data()` RPC (migration 0007 is the single source of truth).

seed.sql keeps category/tag/technology/site_setting inserts (static reference data), but replaces the DO block (sample posts, projects, novels) with a single `SELECT seed_sample_data();` call.

### Pivot sync ordering

In `syncPivot()`: insert new rows first. If insert succeeds, delete old rows. If insert fails, old rows are preserved — no data loss window. (True DB transactions are not available in Edge Functions.)

## Phase 4: Testing

### Test structure

```
supabase/functions/
├── _shared/
│   ├── slug.test.ts          # Unit: slugify edge cases
│   ├── errors.test.ts        # Unit: error response shapes
│   └── validation.test.ts    # Unit: Zod schema valid/invalid cases
├── auth/index.test.ts        # Integration: login/logout/me
├── admin-posts/index.test.ts       # Integration: CRUD + tag sync
├── admin-projects/index.test.ts    # Integration: CRUD + tech sync
├── admin-novels-chapters/index.test.ts  # Integration: novel + chapter CRUD
├── admin-media/index.test.ts       # Integration: upload/delete
└── admin-settings/index.test.ts    # Integration: bulk upsert
```

### Test approach

- Uses `Deno.test()` (Deno native test runner)
- Integration tests require `supabase start` (local Supabase stack)
- Test helper: `createTestAdmin()` — creates admin user via Supabase Auth API, returns JWT
- Each endpoint: minimum 1 happy path + 1 error case
- Unit tests (`_shared/*.test.ts`) run without Supabase — pure logic tests

## Phase 5: CI/CD Pipeline

Replace `.github/workflows/ci.yml` (old PHP/Laravel) with Deno-native pipeline:

```yaml
jobs:
  lint:
    - deno lint supabase/functions/
  type-check:
    - deno check supabase/functions/**/*.ts
  test:
    - Setup Supabase CLI
    - supabase start
    - deno test --allow-all supabase/functions/
```

Requires: `denoland/setup-deno` and `supabase/setup-cli` GitHub Actions.

## Execution Order

Phase 1 → Phase 2 → Phase 3 → Phase 4 → Phase 5. Each phase completes fully (including tests for that phase) before moving to the next.

## Out of Scope

- Rate limiting (can be added later at Supabase config level or via a shared middleware)
- OpenAPI/Swagger documentation generation
- Data migration from old MySQL database
- Batch operations (bulk publish/archive)
- Zod schemas for GET/query parameters (PostgREST handles reads)
