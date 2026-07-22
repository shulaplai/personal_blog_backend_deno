# Final Fix Report — Code Review Findings

Date: 2026-07-22

## Fix 1: admin-novels-chapters — Add existence check to handleNovelUpdate

**File:** `supabase/functions/admin-novels-chapters/index.ts` (lines 171-180)
**Finding:** `handleNovelUpdate` lacked an existence check before the update. A PUT to a non-existent novel ID returned 200 with `data: null`.
**Fix:** Added a `select` query with `.is("deleted_at", null)` before the update block, matching the patterns in `handleChapterUpdate` and admin-projects. Returns `notFound("Novel not found")` if the novel does not exist.

## Fix 2: admin-posts — Add `.is('deleted_at', null)` to handleUpdate existence check

**File:** `supabase/functions/admin-posts/index.ts` (line 134)
**Finding:** The existence check in `handleUpdate` was missing the soft-delete filter `.is("deleted_at", null)`, allowing updates to soft-deleted posts.
**Fix:** Added `.is("deleted_at", null)` to the select query, matching the admin-projects pattern at line 127.

## Fix 3: Empty string slug — Use `||` instead of `??` in create handlers

**Files:**
- `supabase/functions/admin-posts/index.ts` (line 61)
- `supabase/functions/admin-projects/index.ts` (line 57)
- `supabase/functions/admin-novels-chapters/index.ts` (line 113)

**Finding:** `data.slug ?? slugify(data.title)` allowed empty strings to bypass slug auto-generation because `??` only checks `null`/`undefined`. An empty string `""` would be used as the slug.
**Fix:** Changed `??` to `||` in all three create handlers so empty strings also trigger slug generation. An empty string is never a valid slug, so `||` is the correct operator here.

## Fix 4: syncPivot error handling

**File:** `supabase/functions/_shared/db.ts` (lines 42-73)
**Finding:** `syncPivot` returned `Promise<void>` with no error handling. If the insert failed after a successful delete, all pivot row associations were lost silently.
**Fix:** Changed return type to `Promise<{ error: string | null }>`. Now checks the delete result and returns early with error if it fails. Checks the insert result and returns error if it fails. Returns `{ error: null }` on full success. Callers (`admin-posts`, `admin-projects`) already await the result and can now inspect errors.

## Fix 5: checkSlugUnique error handling

**File:** `supabase/functions/_shared/db.ts` (lines 21-26)
**Finding:** `checkSlugUnique` destructured only `{ data }` from the query, ignoring `error`. On a Supabase query error (network, permissions, etc.), `data` would be `null`, causing the function to return `true` (slug "available"), masking the failure.
**Fix:** Now destructures both `{ data, error }`. If `error` is non-null, logs the error via `console.error` and returns `false` (fail-safe: slug not available), preventing duplicate slug inserts from cryptic errors.
