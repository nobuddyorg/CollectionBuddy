import {
  createSignedUrls,
  SIGN_URLS_BATCH_SIZE,
  type ImageListRow,
} from '../../data/images';
import { chunk } from '../../lib/chunk';
import {
  cacheSignedUrls,
  forgetSignedUrls,
  getCachedSignedUrl,
  lastSignedUrl,
  unsignedPaths,
} from './imageCache';
import { readHiddenIds } from './pendingDeletes';
import type { ImageEntry } from './types';

export type ImageEntryData = {
  id: string;
  pathFull: string;
  pathThumb?: string;
};

export type EntryDataByItem = Map<string, Map<string, ImageEntryData>>;

type PerItemEntryData = ReadonlyArray<
  readonly [itemId: string, entryData: Map<string, ImageEntryData>]
>;

/** Photograph rows a page read carried, tagged with the items they cover. */
export type PageImages = { itemIdsKey: string; rows: ImageListRow[] };

// Query order is preserved per item, which keeps the first photograph in the hero slot.
export function groupImageRows(rows: ImageListRow[]): EntryDataByItem {
  const byItem: EntryDataByItem = new Map();
  for (const row of rows) {
    const entryData =
      byItem.get(row.item_id) ?? new Map<string, ImageEntryData>();
    entryData.set(row.id, {
      id: row.id,
      pathFull: row.path_full,
      pathThumb: row.path_thumb ?? undefined,
    });
    byItem.set(row.item_id, entryData);
  }
  return byItem;
}

/** Strip cells beside the hero; photographs past them only show as "+N". */
export const STRIP_MAX = 4;

/** Plates a card can render; only these are signed up front, the rest wait for the carousel. */
export const RENDERABLE_PLATES = 1 + STRIP_MAX;

// A photo within the signing limit is kept only once signed; later ones stay unsigned so counts still see them.
export function toImageEntries(
  entryData: Map<string, ImageEntryData>,
  {
    signedUrlMap,
    limit,
  }: {
    signedUrlMap: ReadonlyMap<string, string | undefined>;
    limit: number;
  },
): ImageEntry[] {
  const entries: ImageEntry[] = [];
  for (const [position, data] of [...entryData.values()].entries()) {
    const urlFull = signedUrlMap.get(data.pathFull);
    if (!urlFull && position < limit) continue;
    entries.push({
      id: data.id,
      pathFull: data.pathFull,
      urlFull,
      pathThumb: data.pathThumb,
      urlThumb: data.pathThumb ? signedUrlMap.get(data.pathThumb) : undefined,
    });
  }
  return entries;
}

export function entryPaths({
  pathFull,
  pathThumb,
}: Pick<ImageEntryData, 'pathFull' | 'pathThumb'>): string[] {
  return pathThumb ? [pathFull, pathThumb] : [pathFull];
}

function pathsOf(entries: Iterable<ImageEntryData>): string[] {
  return [...entries].flatMap(entryPaths);
}

// A path Storage answers without a URL is forgotten; a failed call leaves every signature as it was.
async function signBatch(
  batch: string[],
  signUrls: typeof createSignedUrls,
): Promise<void> {
  const { data: signatures, error: signError } = await signUrls(batch);
  if (signError) {
    console.error('Failed to create signed URLs', signError);
    return;
  }
  const signed = signatures
    .filter((signature) => signature.path && signature.signedUrl)
    .map(
      (signature) =>
        [signature.path as string, signature.signedUrl as string] as const,
    );
  cacheSignedUrls(signed);
  const signedPaths = new Set(signed.map(([path]) => path));
  forgetSignedUrls(batch.filter((path) => !signedPaths.has(path)));
}

// A wanted path whose signing failed keeps its last signature: a stale photograph beats none.
async function signItems(
  perItem: PerItemEntryData,
  {
    signUrls,
    limitOf,
  }: {
    signUrls: typeof createSignedUrls;
    limitOf: (entryData: Map<string, ImageEntryData>) => number;
  },
): Promise<Record<string, ImageEntry[]>> {
  // Settled before signing: a delete or an Undo meanwhile changes what is hidden.
  const limited = perItem.map(
    ([itemId, entryData]) => [itemId, entryData, limitOf(entryData)] as const,
  );
  const wanted = limited.flatMap(([, entryData, limit]) =>
    pathsOf([...entryData.values()].slice(0, limit)),
  );
  await Promise.all(
    chunk(unsignedPaths(wanted), SIGN_URLS_BATCH_SIZE).map((batch) =>
      signBatch(batch, signUrls),
    ),
  );
  const wantedPaths = new Set(wanted);

  const allPaths = perItem.flatMap(([, entryData]) =>
    pathsOf(entryData.values()),
  );
  const signedUrlMap = new Map(
    allPaths.map(
      (path) =>
        [
          path,
          wantedPaths.has(path)
            ? lastSignedUrl(path)
            : getCachedSignedUrl(path),
        ] as const,
    ),
  );

  const result: Record<string, ImageEntry[]> = {};
  for (const [itemId, entryData, limit] of limited) {
    result[itemId] = toImageEntries(entryData, { signedUrlMap, limit });
  }
  return result;
}

// A hidden photo takes a place in the list but no plate, so one more is signed for the photo that moves up.
function platesOf(entryData: Map<string, ImageEntryData>): number {
  const hiddenIds = readHiddenIds();
  const hidden = [...entryData.keys()].filter((id) => hiddenIds.has(id));
  return RENDERABLE_PLATES + hidden.length;
}

/** Signs only what the cards can render. */
export function signEntries(
  perItem: PerItemEntryData,
  signUrls: typeof createSignedUrls = createSignedUrls,
): Promise<Record<string, ImageEntry[]>> {
  return signItems(perItem, { signUrls, limitOf: platesOf });
}

/** Signs every photograph of the given items, for the carousel. */
export function signAllEntries(
  perItem: PerItemEntryData,
  signUrls: typeof createSignedUrls = createSignedUrls,
): Promise<Record<string, ImageEntry[]>> {
  return signItems(perItem, { signUrls, limitOf: () => Infinity });
}

/** Back from shown entries to what signing takes, for a carousel top-up. */
export function entryDataOf(
  entries: ImageEntry[],
): Map<string, ImageEntryData> {
  return new Map(
    entries.map((entry) => [
      entry.id,
      { id: entry.id, pathFull: entry.pathFull, pathThumb: entry.pathThumb },
    ]),
  );
}

/** Puts fresh signatures onto the photos shown by now, by id: whatever was added, moved or replaced meanwhile stays. */
export function mergeSigned(
  entries: ImageEntry[],
  signed: ImageEntry[],
): ImageEntry[] {
  const signedById = new Map(signed.map((entry) => [entry.id, entry]));
  return entries.map((entry) => signedById.get(entry.id) ?? entry);
}

function shownPaths(entries: ImageEntry[]): string[] {
  return entries.flatMap(({ pathFull, urlFull, pathThumb, urlThumb }) =>
    [urlFull && pathFull, urlThumb && pathThumb].filter(
      (path): path is string => Boolean(path),
    ),
  );
}

/** Items on the shown page with a signature that is aged out or near it: the only ones a refresh re-signs. */
export function itemsDueForResigning({
  images,
  pageItemIds,
  now,
}: {
  images: Readonly<Record<string, ImageEntry[]>>;
  pageItemIds: ReadonlySet<string>;
  now: number;
}): string[] {
  return Object.entries(images)
    .filter(
      ([itemId, entries]) =>
        pageItemIds.has(itemId) &&
        unsignedPaths(shownPaths(entries), now).length > 0,
    )
    .map(([itemId]) => itemId);
}

/** A failed listing blanks nothing already shown; an item never shown settles as having none. */
export function keepingShown(
  previous: Readonly<Record<string, ImageEntry[]>>,
  itemIds: string[],
): Record<string, ImageEntry[]> {
  return {
    ...Object.fromEntries(itemIds.map((itemId) => [itemId, []])),
    ...previous,
  };
}
