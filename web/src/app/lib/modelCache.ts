// Outside sw.js's `collectionbuddy-` prefix, whose per-build sweep would re-download a model after every deploy.
export const SEGMENTATION_MODEL_CACHE = 'cb-segmentation-model';
export const FINGERPRINT_MODEL_CACHE = 'cb-fingerprint-model';

/** A model file and the Cache Storage it is kept in, one cache per model so neither evicts the other. */
export type CachedModel = { url: string; cache: string };

export type DownloadProgress = (loaded: number, total: number) => void;

/** The model's own cache; undefined where the browser refuses Cache Storage (a private window, say). */
export async function openModelCache(
  cache: string,
): Promise<Cache | undefined> {
  try {
    return await caches.open(cache);
  } catch (error: unknown) {
    console.warn('No Cache Storage for model cache', cache, error);
    return undefined;
  }
}

/** Whether this browser already holds the model at `url`, so using it needs no download. */
export async function isModelCached({
  url,
  cache,
}: CachedModel): Promise<boolean> {
  const opened = await openModelCache(cache);
  return (await opened?.match(url)) !== undefined;
}
