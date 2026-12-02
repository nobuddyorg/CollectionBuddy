import {
  openModelCache,
  type CachedModel,
  type DownloadProgress,
} from './modelCache';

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
