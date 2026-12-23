import { supabase } from '../supabase';
import { coverFirst } from './cover';
import { IMAGE_LIST_SELECT, type ImageListRow } from './images';
import { ITEM_FIELDS_SELECT, withSignal, type ItemFields } from './items';
import { likePatternFor } from './itemSearch';

/** One entry of a page read, with its photographs and its cover, before `listItems` splits them. */
type ItemWithImages = ItemFields & {
  cover_image_id: string | null;
  images: ImageListRow[];
};

const ITEM_WITH_IMAGES_SELECT = `${ITEM_FIELDS_SELECT},cover_image_id,images(${IMAGE_LIST_SELECT})`;

/** The first page in one request, newest first through the same index as `rawListItemIds`: with no offset, no embed is built for nothing. */
export function rawListFirstPage({
  categoryId,
  to,
  signal,
}: {
  categoryId: string;
  to: number;
  /** Aborts a request superseded by a newer one. */
  signal?: AbortSignal;
}) {
  const query = supabase
    .from('item_categories')
    .select(`items(${ITEM_WITH_IMAGES_SELECT})`)
    .eq('category_id', categoryId);
  return (
    withSignal(query, signal)
      .order('created_at', { ascending: false })
      .order('item_id')
      // The photographs' order, as rawListItemsByIds asks for it.
      .order('created_at', { referencedTable: 'items.images', ascending: true })
      .order('id', { referencedTable: 'items.images', ascending: true })
      .range(0, to)
      // Null where RLS shows the link but not its entry, as with one an editor filed.
      .overrideTypes<{ items: ItemWithImages | null }[], { merge: false }>()
  );
}

/** A later page's item ids, newest first, walking idx_item_categories_cat_created. */
export function rawListItemIds({
  categoryId,
  from,
  to,
  signal,
}: {
  categoryId: string;
  from: number;
  to: number;
  signal?: AbortSignal;
}) {
  // No embed: PostgREST builds one for every row an offset skips, so a deep page would cost O(offset).
  const query = supabase
    .from('item_categories')
    .select('item_id')
    .eq('category_id', categoryId);
  return (
    withSignal(query, signal)
      .order('created_at', { ascending: false })
      // The item id breaks ties, so entries linked in one statement page stably.
      .order('item_id')
      .range(from, to)
  );
}

/** The page's entries by id through items_pkey, each with its photographs via idx_images_item_created_at. */
export function rawListItemsByIds({
  ids,
  signal,
}: {
  ids: string[];
  signal?: AbortSignal;
}) {
  const query = supabase
    .from('items')
    .select(ITEM_WITH_IMAGES_SELECT)
    .in('id', ids);
  return (
    withSignal(query, signal)
      // Photographs oldest-first per item; listItems then puts each entry's cover first, as listImagesForItems does.
      .order('created_at', { referencedTable: 'images', ascending: true })
      .order('id', { referencedTable: 'images', ascending: true })
      .overrideTypes<ItemWithImages[], { merge: false }>()
  );
}

/** The unsearched page's exact total, off item_categories alone: an items join is ~15x dearer. */
export function rawCountItems({
  categoryId,
  signal,
}: {
  categoryId: string;
  signal?: AbortSignal;
}) {
  const query = supabase
    .from('item_categories')
    .select('item_id', { count: 'exact', head: true })
    .eq('category_id', categoryId);
  return withSignal(query, signal);
}

/** The searched page, its total and its photographs in one `filter_category_entries` call, an RLS-bypassing ILIKE, place and tag filter. */
export function rawSearchCategoryItems({
  categoryId,
  likePattern,
  place,
  tag,
  from,
  to,
  signal,
}: {
  categoryId: string;
  /** Left out where only a place narrows the page. */
  likePattern?: string;
  /** The exact place text a map pin stands for; left out where none narrows it. */
  place?: string;
  /** One stored tag, matched exactly; left out where none narrows it. */
  tag?: string;
  from: number;
  to: number;
  signal?: AbortSignal;
}) {
  const query = supabase.rpc(
    'filter_category_entries',
    {
      cat_id: categoryId,
      like_pattern: likePattern,
      at_place: place,
      with_tag: tag,
      page_from: from,
      page_to: to,
    },
    { get: true },
  );
  return withSignal(query, signal).overrideTypes<
    SearchItemRow[],
    { merge: false }
  >();
}

type SearchItemRow = ItemFields & {
  total_count: number;
  images: ImageListRow[];
};

/** Just the item's own fields, dropping whatever a read carried alongside. */
function itemFieldsOf({
  id,
  title,
  description,
  place,
  place_lat,
  place_lng,
  tags,
}: ItemFields): ItemFields {
  return { id, title, description, place, place_lat, place_lng, tags };
}

type RowsRead =
  | { rows: ItemWithImages[]; error: null }
  | { rows: null; error: NonNullable<unknown> };

type PageParams = {
  categoryId: string;
  from: number;
  to: number;
  signal?: AbortSignal;
};

async function firstPageRows(
  params: PageParams,
  rawFirstPage: typeof rawListFirstPage,
): Promise<RowsRead> {
  const { data, error } = await rawFirstPage(params);
  if (error) return { rows: null, error };
  return { rows: data.flatMap((link) => link.items ?? []), error: null };
}

/** The rows in `ids` order; an id whose entry was deleted between the two reads drops out. */
function inIdOrder<T extends { id: string }>(ids: string[], rows: T[]): T[] {
  const byId = new Map(rows.map((row) => [row.id, row] as const));
  return ids.flatMap((id) => byId.get(id) ?? []);
}

/** Two requests, so PostgREST embeds only the page's own entries, not every one the offset skips. */
async function laterPageRows(
  params: PageParams,
  { rawIds, rawItems }: Required<Pick<ListItemsCalls, 'rawIds' | 'rawItems'>>,
): Promise<RowsRead> {
  const { data: links, error } = await rawIds(params);
  if (error) return { rows: null, error };
  const ids = links.map((link) => link.item_id);
  if (ids.length === 0) return { rows: [], error: null };

  const { data, error: itemsError } = await rawItems({
    ids,
    signal: params.signal,
  });
  if (itemsError) return { rows: null, error: itemsError };
  return { rows: inIdOrder(ids, data), error: null };
}

type PageRead =
  | {
      data: ItemFields[];
      count: number;
      imageRows: ImageListRow[];
      error: null;
    }
  | {
      data: null;
      count: null;
      imageRows: null;
      error: NonNullable<unknown>;
    };

function failedPage(error: NonNullable<unknown>): PageRead {
  return { data: null, error, count: null, imageRows: null };
}

/** The searched page, its photographs, and its total, read off the first row whichever page that is. */
async function searchedPage(
  params: {
    categoryId: string;
    likePattern?: string;
    place?: string;
    tag?: string;
    from: number;
    to: number;
    signal?: AbortSignal;
  },
  rawSearch: typeof rawSearchCategoryItems,
): Promise<PageRead> {
  const search = (from: number, to: number) =>
    rawSearch({
      categoryId: params.categoryId,
      likePattern: params.likePattern,
      place: params.place,
      tag: params.tag,
      from,
      to,
      signal: params.signal,
    });
  const { data, error } = await search(params.from, params.to);
  if (error) return failedPage(error);
  if (data.length > 0 || params.from === 0) {
    const count = data.length > 0 ? data[0].total_count : 0;
    return {
      data: data.map(itemFieldsOf),
      error: null,
      count,
      imageRows: data.flatMap((row) => row.images),
    };
  }

  // Past the end no row carries total_count, and a 0 would clamp the grid to "No results".
  const { data: first, error: firstError } = await search(0, 0);
  if (firstError) return failedPage(firstError);
  return {
    data: [],
    error: null,
    count: first[0]?.total_count ?? 0,
    imageRows: [],
  };
}

type ListItemsCalls = {
  rawFirstPage?: typeof rawListFirstPage;
  rawIds?: typeof rawListItemIds;
  rawItems?: typeof rawListItemsByIds;
  rawCount?: typeof rawCountItems;
  rawSearch?: typeof rawSearchCategoryItems;
};

/** The catalogue page, newest first, with its photograph rows on both paths; a search, a place or a tag narrows it through the RPC. */
export async function listItems(
  params: {
    categoryId: string;
    search: string;
    /** One map pin's exact place text, or '' for every place. */
    place?: string;
    /** One tag, matched exactly, or '' for every tag. */
    tag?: string;
    from: number;
    to: number;
    signal?: AbortSignal;
  },
  {
    rawFirstPage = rawListFirstPage,
    rawIds = rawListItemIds,
    rawItems = rawListItemsByIds,
    rawCount = rawCountItems,
    rawSearch = rawSearchCategoryItems,
  }: ListItemsCalls = {},
): Promise<PageRead> {
  const likePattern = likePatternFor(params.search) ?? undefined;
  const place = params.place || undefined;
  const tag = params.tag || undefined;
  if (likePattern || place || tag) {
    return searchedPage({ ...params, likePattern, place, tag }, rawSearch);
  }

  const [{ rows, error }, { count, error: countError }] = await Promise.all([
    params.from === 0
      ? firstPageRows(params, rawFirstPage)
      : laterPageRows(params, { rawIds, rawItems }),
    rawCount(params),
  ]);
  if (error !== null) return failedPage(error);
  if (countError) return failedPage(countError);
  return {
    data: rows.map(itemFieldsOf),
    error: null,
    count: count ?? 0,
    imageRows: rows.flatMap((row) =>
      coverFirst(row.images, row.cover_image_id),
    ),
  };
}
