import { chunk } from '../lib/chunk';
import { readAllPages } from '../lib/pages';
import { supabase } from '../supabase';
import type { Database } from './database.types';
import { likePatternFor } from './itemSearch';
import { ID_FILTER_CHUNK_SIZE, POSTGREST_MAX_ROWS } from './postgrestLimits';

type ItemRow = Database['public']['Tables']['items']['Row'];
type ItemInsert = Database['public']['Tables']['items']['Insert'];
export type ItemUpdate = Database['public']['Tables']['items']['Update'];

// One list for the type and the `.select()` string: `.overrideTypes()` asserts, it never checks.
const ITEM_FIELD_KEYS = [
  'id',
  'title',
  'description',
  'place',
  'place_lat',
  'place_lng',
  'tags',
] as const;
export type ItemFields = Pick<ItemRow, (typeof ITEM_FIELD_KEYS)[number]>;
export type ItemEditableFieldKey = Exclude<
  (typeof ITEM_FIELD_KEYS)[number],
  'id'
>;

/** One distinct place in a category; `ids` is every item there without finite coordinates. */
export interface PlaceGroupRow {
  place: string;
  place_lat: number | null;
  place_lng: number | null;
  titles: string[];
  ids: string[];
}

export const ITEM_FIELDS_SELECT = ITEM_FIELD_KEYS.join(',');

/** `abortSignal` only stores what it is given, so an absent signal needs no branch at call sites. */
export function withSignal<T extends { abortSignal(signal: AbortSignal): T }>(
  query: T,
  signal: AbortSignal | undefined,
): T {
  return query.abortSignal(signal as AbortSignal);
}

export function updateItem(
  id: string,
  payload: Pick<ItemUpdate, ItemEditableFieldKey>,
) {
  return supabase
    .from('items')
    .update(payload)
    .eq('id', id)
    .select(ITEM_FIELDS_SELECT)
    .single<ItemFields>();
}

/** The coordinates looked up for `place`, and the items to write them on. */
type PlaceUpdate = {
  place: string;
  ids: string[];
  payload: Pick<ItemUpdate, 'place_lat' | 'place_lng'>;
};

/** One `.in()` filter's worth of items; an item given another place since the lookup began is left alone. */
export function rawUpdateItemsPlace({ place, ids, payload }: PlaceUpdate) {
  return supabase
    .from('items')
    .update(payload)
    .in('id', ids)
    .eq('place', place);
}

/** A delete that matched no row fails while the entry can still be read; one its collection's delete took first is done. */
export async function deleteItem(id: string): Promise<{ error: Error | null }> {
  // Zero rows, not an error, is also how RLS refuses a delete.
  const deleted = await supabase
    .from('items')
    .delete()
    .eq('id', id)
    .select('id');
  if (deleted.error !== null) return deleted;
  if (deleted.data.length > 0) return { error: null };
  const remaining = await supabase
    .from('items')
    .select('id')
    .eq('id', id)
    .maybeSingle();
  if (remaining.error !== null) return remaining;
  if (remaining.data === null) return { error: null };
  return { error: new Error(`Entry ${id} was not deleted`) };
}

/** An entry's own fields, as the form edits them. */
type NewItem = Pick<ItemInsert, ItemEditableFieldKey>;

/** An entry the form sends: its id chosen by the caller, so a photo can follow it; its timestamp the database's. */
export type NamedNewItem = NewItem & { id: string };

/** An entry an import sends: its id and timestamp are chosen by the caller. */
export type ImportedItemInsert = NewItem & { id: string; created_at: string };

// One transaction for the entries and their links, so a failed request leaves no entry in no category.
export function createItemsInCategory(
  categoryId: string,
  entries: NamedNewItem[] | ImportedItemInsert[],
) {
  // user_id is never sent: enforce_user_id() fills it from the JWT, so no row changes hands.
  return supabase.rpc('create_items_in_category', {
    target_category_id: categoryId,
    entries,
  });
}

/** One page of places grouped in Postgres (`list_category_places`, security invoker, ordered by place) under the list's search gate. */
export function rawListCategoryPlaces({
  categoryId,
  search,
  from,
  to,
  signal,
}: {
  categoryId: string;
  search: string;
  from: number;
  to: number;
  signal?: AbortSignal;
}) {
  const query = supabase
    .rpc(
      'list_category_places',
      { cat_id: categoryId, like_pattern: likePatternFor(search) ?? undefined },
      { get: true },
    )
    .range(from, to);
  return withSignal(query, signal).overrideTypes<
    PlaceGroupRow[],
    { merge: false }
  >();
}

/** Every place in the category, paged past the row cap; `rawList` exists for its test. */
export async function listCategoryPlaces(
  {
    categoryId,
    search,
    signal,
  }: { categoryId: string; search: string; signal?: AbortSignal },
  rawList: typeof rawListCategoryPlaces = rawListCategoryPlaces,
): Promise<{ data: PlaceGroupRow[] | null; error: unknown }> {
  return readAllPages<PlaceGroupRow>(POSTGREST_MAX_ROWS, (from, to) =>
    rawList({ categoryId, search, from, to, signal }),
  );
}

/** Writes a geocoded place onto every item at it, one request per chunk; `updatePage` is for the test. */
export async function updateItemsPlace(
  { place, ids, payload }: PlaceUpdate,
  updatePage: typeof rawUpdateItemsPlace = rawUpdateItemsPlace,
): Promise<{ error: unknown }> {
  for (const page of chunk(ids, ID_FILTER_CHUNK_SIZE)) {
    const { error } = await updatePage({ place, ids: page, payload });
    if (error) return { error };
  }
  return { error: null };
}
