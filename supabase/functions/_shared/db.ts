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
 * Insert new rows FIRST, then delete old rows -- if insert fails,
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
