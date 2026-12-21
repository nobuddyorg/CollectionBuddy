import { chunk } from '../lib/chunk';
import { MAX_CATEGORY_NAME_LENGTH } from '../lib/textLimits';
import { readAllChunks, readAllKeysetPages } from '../lib/pages';
import { supabase } from '../supabase';
import type { Database } from './database.types';
import { afterKeyset } from './keyset';
import { ID_FILTER_CHUNK_SIZE, POSTGREST_MAX_ROWS } from './postgrestLimits';
import type { ShareRole } from './shares';

type CategoryRow = Database['public']['Tables']['categories']['Row'];
/** How a card shows two photos side by side; the database's check constraint holds the same three. */
export type PairLayout = 'square' | 'portrait' | 'whole';
const CATEGORY_KEYS = ['id', 'name', 'user_id', 'pair_layout'] as const;
type CategoryCore = Omit<
  Pick<CategoryRow, (typeof CATEGORY_KEYS)[number]>,
  'pair_layout'
> & { pair_layout: PairLayout };
const CATEGORY_SELECT = CATEGORY_KEYS.join(',');
// category_shares is RLS-scoped to the caller's own role; a missing array reads as empty.
export type CategorySummary = CategoryCore & {
  category_shares?: { role: ShareRole }[];
};

/** UX only, RLS decides: the owner, or a grantee whose own share row says `editor`. */
export function canEditCategory(
  category: CategorySummary,
  userId: string,
): boolean {
  if (category.user_id === userId) return true;
  return (
    category.category_shares?.some((share) => share.role === 'editor') ?? false
  );
}

/** `base` cut so that `suffix` still fits the name limit, counted in code points as `char_length` counts. */
function fitName(base: string, suffix: string): string {
  const room = MAX_CATEGORY_NAME_LENGTH - suffix.length;
  // Trimmed, as the normalising trigger would, so the name checked is the name stored.
  const fitted = Array.from(base).slice(0, room).join('').trimEnd();
  return `${fitted}${suffix}`;
}

/** `base`, or `base (2)`, `base (3)`, ... past every name, case-insensitive like the unique index, within the length limit. */
export function uniqueCategoryName(
  base: string,
  existingNames: string[],
): string {
  const taken = new Set(existingNames.map((name) => name.toLowerCase()));
  const name = fitName(base, '');
  if (!taken.has(name.toLowerCase())) return name;
  // `name` is itself taken, so at most `taken.size - 1` candidates can be: one is always free.
  return Array.from({ length: taken.size }, (_, i) =>
    fitName(base, ` (${i + 2})`),
  ).find((candidate) => !taken.has(candidate.toLowerCase()))!;
}

export function listCategories() {
  return supabase
    .from('categories')
    .select(`${CATEGORY_SELECT},category_shares(role)`)
    .overrideTypes<CategorySummary[], { merge: false }>();
}

export function createCategory(name: string) {
  return (
    supabase
      .from('categories')
      // user_id is never sent: enforce_user_id() fills it from the JWT, so no row changes hands.
      .insert({ name } as Database['public']['Tables']['categories']['Insert'])
      .select(CATEGORY_SELECT)
      .single<CategoryCore>()
  );
}

// A trigger normalises the name, so callers merge the returned row; category_shares stays unselected.
export function renameCategory(id: string, name: string) {
  return supabase
    .from('categories')
    .update({ name })
    .eq('id', id)
    .select(CATEGORY_SELECT)
    .single<CategoryCore>();
}

export function setCategoryPairLayout(id: string, layout: PairLayout) {
  return supabase
    .from('categories')
    .update({ pair_layout: layout })
    .eq('id', id)
    .select(CATEGORY_SELECT)
    .single<CategoryCore>();
}

export function deleteCategory(id: string) {
  return supabase.from('categories').delete().eq('id', id);
}

type CategoryLink = { item_id: string; created_at: string };

// Keyset-paged oldest-first on idx_item_categories_cat_created, the export's order; a link added mid-walk lands last.
function rawListItemIdsForCategory({
  categoryId,
  after,
}: {
  categoryId: string;
  after: CategoryLink | null;
}) {
  let query = supabase
    .from('item_categories')
    .select('item_id,created_at')
    .eq('category_id', categoryId);
  if (after) {
    query = afterKeyset(query, {
      first: { column: 'created_at', value: after.created_at },
      second: { column: 'item_id', value: after.item_id },
    });
  }
  return query.order('created_at').order('item_id').limit(POSTGREST_MAX_ROWS);
}

/** Every item id linked to this category, paged past the row cap; `listPage` exists for the test. */
export async function listItemIdsForCategory(
  categoryId: string,
  listPage: typeof rawListItemIdsForCategory = rawListItemIdsForCategory,
): Promise<{ data: string[] | null; error: unknown }> {
  const paged = await readAllKeysetPages<CategoryLink>(
    POSTGREST_MAX_ROWS,
    (after) => listPage({ categoryId, after }),
  );
  if (paged.error !== null) return { data: null, error: paged.error };
  return { data: paged.data.map((row) => row.item_id), error: null };
}

export function countItemsForCategory(categoryId: string) {
  return supabase
    .from('item_categories')
    .select('item_id', { count: 'exact', head: true })
    .eq('category_id', categoryId);
}

type ItemLink = { item_id: string; category_id: string };

// Keyset-paged on the primary key (item_id, category_id), which also serves the `.in()`.
function rawListItemIdsLinkedElsewhere({
  itemIds,
  excludingCategoryId,
  after,
}: {
  itemIds: string[];
  excludingCategoryId: string;
  after: ItemLink | null;
}) {
  let query = supabase
    .from('item_categories')
    .select('item_id,category_id')
    .in('item_id', itemIds)
    .neq('category_id', excludingCategoryId);
  if (after) {
    query = afterKeyset(query, {
      first: { column: 'item_id', value: after.item_id },
      second: { column: 'category_id', value: after.category_id },
    });
  }
  return query.order('item_id').order('category_id').limit(POSTGREST_MAX_ROWS);
}

/** Which items would NOT be orphaned; on `error` abort the deletion rather than act on a partial set. */
export async function listItemIdsLinkedElsewhere(
  {
    itemIds,
    excludingCategoryId,
  }: { itemIds: string[]; excludingCategoryId: string },
  listPage: typeof rawListItemIdsLinkedElsewhere = rawListItemIdsLinkedElsewhere,
): Promise<{ data: string[] | null; error: unknown }> {
  const rows = await readAllChunks(
    chunk(itemIds, ID_FILTER_CHUNK_SIZE),
    (ids) =>
      readAllKeysetPages<ItemLink>(POSTGREST_MAX_ROWS, (after) =>
        listPage({ itemIds: ids, excludingCategoryId, after }),
      ),
  );
  if (rows.error !== null) return { data: null, error: rows.error };
  return {
    data: Array.from(new Set(rows.data.map((row) => row.item_id))),
    error: null,
  };
}
