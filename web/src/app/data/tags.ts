import type { ReadResult } from '../lib/pages';
import { supabase } from '../supabase';

/** The tags a collection's entries carry, most used first; at most the 1000 `list_category_tags()` (0048) answers with. */
export async function listCategoryTags(
  categoryId: string,
): Promise<ReadResult<string[]>> {
  const { data, error } = await supabase.rpc('list_category_tags', {
    cat_id: categoryId,
  });
  if (error) return { data: null, error };
  return { data: data.map((row) => row.tag), error: null };
}

/** The tags of a few entries, in no particular order; one the caller cannot read is left out. */
export function listEntryTags(entryIds: string[]) {
  return supabase.from('items').select('id, tags').in('id', entryIds);
}
