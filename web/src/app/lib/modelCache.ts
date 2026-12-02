// Outside sw.js's `collectionbuddy-` prefix, whose per-build sweep would re-download a model after every deploy.
export const SEGMENTATION_MODEL_CACHE = 'cb-segmentation-model';
export const FINGERPRINT_MODEL_CACHE = 'cb-fingerprint-model';

/** A model file and the Cache Storage it is kept in, one cache per model so neither evicts the other. */
export type CachedModel = { url: string; cache: string };

export type DownloadProgress = (loaded: number, total: number) => void;

/** The model's own cache; undefined where the browser refuses Cache Storage (a private window, say). */
async function openModelCache(cache: string): Promise<Cache | undefined> {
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

async function readAll(
  response: Response,
  onProgress: DownloadProgress,
): Promise<Uint8Array<ArrayBuffer>> {
  const total = Number(response.headers.get('content-length')) || 0;
  const reader = response.body!.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded, total);
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return bytes;
}

async function download(
  url: string,
  onProgress: DownloadProgress,
): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(`The model did not download: HTTP ${response.status}`);
  }
  return readAll(response, onProgress);
}

/** The model's bytes: from its cache, else downloaded once and kept there, replacing any older version of it. */
export async function loadModel(
  { url, cache }: CachedModel,
  onProgress: DownloadProgress,
): Promise<Uint8Array<ArrayBuffer>> {
  const opened = await openModelCache(cache);
  const cached = await opened?.match(url);
  if (cached) return new Uint8Array(await cached.arrayBuffer());
  const bytes = await download(url, onProgress);
  if (opened) {
    // `url` missed, so whatever this model's cache holds is an older version of it.
    const stale = await opened.keys();
    await Promise.all(stale.map((request) => opened.delete(request)));
    await opened.put(url, new Response(bytes));
  }
  return bytes;
}
