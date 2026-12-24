import type { Suggestion } from '../../data/suggestions';
import { listEntryTags } from '../../data/tags';
import type { DownloadProgress } from '../../lib/fingerprint';
import { loadLookupRuntime } from '../Lookup/load';
import { markLookupModelReady } from '../Lookup/modelPreload';
import { sharedByNearest } from './sharedByNearest';

/** What the collection's entries that look like `photo` have in common; the photo stays on this device. */
export async function suggestFromSimilar(
  { photo, categoryId }: { photo: File; categoryId: string },
  options: {
    signal: AbortSignal;
    onProgress: (progress: DownloadProgress) => void;
  },
): Promise<Suggestion> {
  const { lookUp } = await loadLookupRuntime();
  const { result } = await lookUp(photo, options);
  markLookupModelReady();
  const similar =
    result.kind === 'nothing'
      ? []
      : result.matches.filter((entry) => entry.category_id === categoryId);
  const { data, error } = await listEntryTags(
    similar.map((entry) => entry.item_id),
  );
  if (error) throw error;
  const tagsOf = new Map(data.map(({ id, tags }) => [id, tags]));
  return sharedByNearest(
    similar.map(({ item_id, place }) => ({
      place,
      tags: tagsOf.get(item_id) ?? [],
    })),
  );
}
