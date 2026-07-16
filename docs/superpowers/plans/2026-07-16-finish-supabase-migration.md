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
