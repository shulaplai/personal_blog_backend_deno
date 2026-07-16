# Finish Supabase Migration

**Date:** 2026-07-16
**Status:** Approved
**Supabase Project:** `eaqqcddvppuiahoeturs` (personal-blog-backend)

## Summary

The project is ~80% through migrating from Laravel 13 (MySQL/Redis/MinIO/Sanctum) to Supabase (PostgreSQL/Auth/Storage/Edge Functions). This spec covers the remaining work to finish and deploy.

## What's Already Done

- 7 PostgreSQL migrations: all 13+ tables, pivot tables, DB views, RLS policies, permission grants, seed data RPC
- 13 PostgREST views replacing all Laravel API Resources (post_list_view, novel_detail_view, etc.)
- 6 Deno Edge Functions: auth, admin-posts, admin-projects, admin-novels-chapters, admin-media, admin-settings
- Storage media bucket with public read / admin write policies
- Seed data: categories, tags, technologies, site settings, sample content
- Project linked to `eaqqcddvppuiahoeturs.supabase.co`

## Scope

### 1. Deno 2 Import Modernization

The 6 edge functions use deprecated Deno 1 imports. Fix:

- Create `supabase/functions/deno.json` with npm import map for `@supabase/supabase-js@2`
- Replace `serve()` from `deno.land/std@0.177.0` with native `Deno.serve()` (built into Deno 2)
- Replace `esm.sh/@supabase/supabase-js@2` import with `@supabase/supabase-js` from import map

### 2. Shared Utilities

Auth check + admin verification + CORS boilerplate is duplicated across 5 admin functions. Extract:

- `supabase/functions/_shared/auth.ts` — `requireAdmin(req)` validates JWT, checks `is_admin`, returns `{user}` or error `Response`
- `supabase/functions/_shared/cors.ts` — `corsHeaders()` and `handleCors()` helpers

### 3. Cleanup Old Stack

Remove the Laravel backend and its infrastructure:

- Delete `backend/` directory (Laravel 13 application)
- Delete `deployment/` directory (Docker prod config)
- Delete root `docker-compose.yml` (MySQL/Redis/MinIO local dev)
- Update `CLAUDE.md` — replace Laravel commands with Supabase local dev + deploy commands
- Update `.env.example` — Supabase env vars instead of MySQL/MinIO
- Update `README.md` — Supabase-based setup instructions

### 4. Deploy

- `supabase db push` — push all 7 migrations to linked project
- `supabase functions deploy` — deploy all 6 edge functions
- Run seed data RPC to populate initial data

## Out of Scope

- Public-facing edge functions (public GET endpoints use PostgREST directly via views — sufficient)
- Input validation library (Zod) — future improvement
- CI/CD pipeline for Supabase deploys — future improvement
- Data migration from old MySQL database — handled separately if needed

## Files Changed

| Action | File |
|--------|------|
| CREATE | `supabase/functions/deno.json` |
| CREATE | `supabase/functions/_shared/auth.ts` |
| CREATE | `supabase/functions/_shared/cors.ts` |
| EDIT | `supabase/functions/auth/index.ts` |
| EDIT | `supabase/functions/admin-posts/index.ts` |
| EDIT | `supabase/functions/admin-projects/index.ts` |
| EDIT | `supabase/functions/admin-novels-chapters/index.ts` |
| EDIT | `supabase/functions/admin-media/index.ts` |
| EDIT | `supabase/functions/admin-settings/index.ts` |
| DELETE | `backend/` (directory) |
| DELETE | `deployment/` (directory) |
| DELETE | `docker-compose.yml` |
| EDIT | `CLAUDE.md` |
| EDIT | `.env.example` |
| EDIT | `README.md` |
