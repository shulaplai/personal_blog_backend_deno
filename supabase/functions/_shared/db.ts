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

  const { data, error } = await query.maybeSingle();
  if (error) {
    console.error(`checkSlugUnique error for table ${table}:`, error.message);
    return false;
  }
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

export async function syncPivot(
  table: string,
  parentCol: string,
  parentId: string,
  childCol: string,
  childIds: number[],
): Promise<{ error: string | null }> {
  const { error: deleteError } = await getSupabaseAdmin()
    .from(table)
    .delete()
    .eq(parentCol, parentId);

  if (deleteError) {
    return { error: deleteError.message };
  }

  if (childIds.length > 0) {
    const rows = childIds.map((childId) => ({
      [parentCol]: parentId,
      [childCol]: childId,
    }));
    const { error: insertError } = await getSupabaseAdmin()
      .from(table)
      .insert(rows);

    if (insertError) {
      return { error: insertError.message };
    }
  }

  return { error: null };
}
