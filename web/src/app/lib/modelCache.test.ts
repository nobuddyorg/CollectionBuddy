import { afterEach, describe, expect, it, vi } from 'vitest';

import { isModelCached, loadModel } from './modelCache';

const MODEL_URL = 'https://example.test/models/isnet.onnx';
const MODEL = { url: MODEL_URL, cache: 'cb-segmentation-model' };

function cacheHolding(urls: string[]) {
  return {
    match: vi.fn(async (url: string) =>
      urls.includes(url) ? new Response('model') : undefined,
    ),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('isModelCached', () => {
  it('finds a model this browser already holds, in the model cache', async () => {
    const open = vi.fn(async () => cacheHolding([MODEL_URL]));
    vi.stubGlobal('caches', { open });

    expect(await isModelCached(MODEL)).toBe(true);
    expect(open).toHaveBeenCalledWith('cb-segmentation-model');
  });

  it('misses a model it never downloaded, or one cached under an older name', async () => {
    vi.stubGlobal('caches', {
      open: vi.fn(async () =>
        cacheHolding(['https://example.test/models/older.onnx']),
      ),
    });

    expect(await isModelCached(MODEL)).toBe(false);
  });

  it('counts a browser that refuses Cache Storage as not having it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const refusal = new Error('SecurityError');
    vi.stubGlobal('caches', {
      open: vi.fn(async () => {
        throw refusal;
      }),
    });

    expect(await isModelCached(MODEL)).toBe(false);
    expect(warn).toHaveBeenCalledWith(
      'No Cache Storage for model cache',
      'cb-segmentation-model',
      refusal,
    );
  });
});

function fakeCache(entries: Record<string, Uint8Array<ArrayBuffer>> = {}) {
  const stored = new Map(Object.entries(entries));
  return {
    stored,
    match: vi.fn(async (url: string) =>
      stored.has(url) ? new Response(stored.get(url)) : undefined,
    ),
    keys: vi.fn(async () => [...stored.keys()].map((url) => new Request(url))),
    delete: vi.fn(async (request: Request) => stored.delete(request.url)),
    put: vi.fn(async (url: string, response: Response) => {
      stored.set(url, new Uint8Array(await response.arrayBuffer()));
    }),
  };
}

function streamed(chunks: number[][], headers: Record<string, string> = {}) {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(Uint8Array.from(chunk));
      controller.close();
    },
  });
  return new Response(body, { headers });
}

describe('loadModel', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads a cached model without touching the network', async () => {
    const cache = fakeCache({ [MODEL_URL]: Uint8Array.from([7, 8]) });
    vi.stubGlobal('caches', { open: vi.fn(async () => cache) });
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const bytes = await loadModel(MODEL, vi.fn());

    expect(Array.from(bytes)).toEqual([7, 8]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('downloads the model once, reporting progress, and keeps it in its own cache', async () => {
    const cache = fakeCache();
    const open = vi.fn(async () => cache);
    vi.stubGlobal('caches', { open });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => streamed([[1, 2], [3]], { 'content-length': '3' })),
    );
    const onProgress = vi.fn();

    const bytes = await loadModel(MODEL, onProgress);

    expect(Array.from(bytes)).toEqual([1, 2, 3]);
    expect(onProgress.mock.calls).toEqual([
      [2, 3],
      [3, 3],
    ]);
    expect(open).toHaveBeenCalledWith('cb-segmentation-model');
    expect(Array.from(cache.stored.get(MODEL_URL)!)).toEqual([1, 2, 3]);
  });

  it('replaces an older model it cached under another name', async () => {
    const oldUrl = 'https://example.test/models/older.onnx';
    const cache = fakeCache({ [oldUrl]: Uint8Array.from([9]) });
    vi.stubGlobal('caches', { open: vi.fn(async () => cache) });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => streamed([[1]])),
    );

    await loadModel(MODEL, vi.fn());

    expect([...cache.stored.keys()]).toEqual([MODEL_URL]);
  });

  it('reports an unknown total as 0 when the response names no length', async () => {
    vi.stubGlobal('caches', { open: vi.fn(async () => fakeCache()) });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => streamed([[1]])),
    );
    const onProgress = vi.fn();

    await loadModel(MODEL, onProgress);

    expect(onProgress).toHaveBeenCalledWith(1, 0);
  });

  it('still downloads when the browser refuses Cache Storage, and says so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('caches', {
      open: vi.fn(async () => {
        throw new DOMException('denied', 'SecurityError');
      }),
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => streamed([[5]])),
    );

    expect(Array.from(await loadModel(MODEL, vi.fn()))).toEqual([5]);
    expect(warn).toHaveBeenCalledWith(
      'No Cache Storage for model cache',
      'cb-segmentation-model',
      expect.any(DOMException),
    );
    warn.mockRestore();
  });

  it('fails on a missing model rather than caching an error page', async () => {
    const cache = fakeCache();
    vi.stubGlobal('caches', { open: vi.fn(async () => cache) });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not found', { status: 404 })),
    );

    await expect(loadModel(MODEL, vi.fn())).rejects.toThrow('HTTP 404');
    expect(cache.put).not.toHaveBeenCalled();
  });

  it('fails on a response with no body', async () => {
    vi.stubGlobal('caches', { open: vi.fn(async () => fakeCache()) });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null)),
    );

    await expect(loadModel(MODEL, vi.fn())).rejects.toThrow('HTTP 200');
  });
});
