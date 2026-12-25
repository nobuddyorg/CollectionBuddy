import type { Suggestion } from '../../data/suggestions';
import { listEntryTags } from '../../data/tags';
import type { DownloadProgress } from '../../lib/fingerprint';
import { loadLookupRuntime } from '../Lookup/load';
import { markLookupModelReady } from '../Lookup/modelPreload';
import { sharedByNearest } from './sharedByNearest';

/** Each entry's tags by its id; nothing is asked for no entries. */
async function readTags(entryIds: string[]): Promise<Map<string, string[]>> {
  if (entryIds.length === 0) return new Map();
  const { data, error } = await listEntryTags(entryIds);
  if (error) throw error;
  return new Map(data.map(({ id, tags }) => [id, tags]));
}

/** What the collection's other entries that look like `photo` have in common; the photo stays on this device. */
export async function suggestFromSimilar(
  {
    photo,
    categoryId,
    entryId,
  }: {
    photo: File;
    categoryId: string;
    /** The entry the photo belongs to, which would be its own best match; unset for a new one. */
    entryId?: string;
  },
  options: {
    signal: AbortSignal;
    onProgress: (progress: DownloadProgress) => void;
  },
): Promise<Suggestion> {
  const { findLookalikes } = await loadLookupRuntime();
  const result = await findLookalikes(photo, {
    ...options,
    exceptEntryId: entryId,
  });
  markLookupModelReady();
  const similar =
    result.kind === 'nothing'
      ? []
      : result.matches.filter((entry) => entry.category_id === categoryId);
  const tagsOf = await readTags(similar.map((entry) => entry.item_id));
  return sharedByNearest(
    similar.map(({ item_id, place }) => ({
      place,
      tags: tagsOf.get(item_id) ?? [],
    })),
  );
}
