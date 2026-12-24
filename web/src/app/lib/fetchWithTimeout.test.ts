import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchWithTimeout } from './fetchWithTimeout';

const URL_ASKED = 'https://example.supabase.co/storage/v1/object/item-images/a';

/** A server that takes the request and never answers: only the request's own signal can end it. */
const neverAnswers = vi.fn<typeof fetch>(
  (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.throwIfAborted();
      init?.signal?.addEventListener('abort', () =>
        reject(init.signal?.reason as Error),
      );
    }),
);

/** Stands in for the browser's clock: the limit a request asks for is reached as soon as `limit` is aborted. */
function holdClock() {
  const limit = new AbortController();
  const timeout = vi
    .spyOn(AbortSignal, 'timeout')
    .mockReturnValue(limit.signal);
  const runOut = () =>
    limit.abort(new DOMException('timed out', 'TimeoutError'));
  return { timeout, runOut };
}

describe('fetchWithTimeout', () => {
  beforeEach(() => vi.stubGlobal('fetch', neverAnswers));

  afterEach(() => {
    neverAnswers.mockClear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('ends a request that is never answered, two minutes in', async () => {
    const { timeout, runOut } = holdClock();

    const request = fetchWithTimeout(URL_ASKED, { method: 'POST' });
    runOut();

    await expect(request).rejects.toThrow('timed out');
    expect(timeout).toHaveBeenCalledExactlyOnceWith(120_000);
  });

  it('gives an upload five minutes, as an import sends six photos over one line', async () => {
    const { timeout, runOut } = holdClock();

    const request = fetchWithTimeout(URL_ASKED, {
      method: 'POST',
      body: new FormData(),
    });
    runOut();

    await expect(request).rejects.toThrow('timed out');
    expect(timeout).toHaveBeenCalledExactlyOnceWith(300_000);
  });

  it('reports the limit as an abort, which the database client does not repeat', async () => {
    const { runOut } = holdClock();

    const request = fetchWithTimeout(URL_ASKED);
    runOut();

    await expect(request).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('passes any other failure on as it is, so the client still repeats a read', async () => {
    const offline = new TypeError('Failed to fetch');
    neverAnswers.mockRejectedValueOnce(offline);

    await expect(fetchWithTimeout(URL_ASKED)).rejects.toBe(offline);
  });

  it('sends the request as given', async () => {
    const answer = new Response('stored');
    neverAnswers.mockResolvedValueOnce(answer);

    await expect(
      fetchWithTimeout(URL_ASKED, { method: 'POST', body: 'bytes' }),
    ).resolves.toBe(answer);
    expect(neverAnswers).toHaveBeenCalledWith(
      URL_ASKED,
      expect.objectContaining({ method: 'POST', body: 'bytes' }),
    );
  });

  it('times a request given nothing but its URL', async () => {
    neverAnswers.mockResolvedValueOnce(new Response());

    await fetchWithTimeout(URL_ASKED);

    expect(neverAnswers).toHaveBeenCalledWith(URL_ASKED, {
      signal: expect.any(AbortSignal) as AbortSignal,
    });
  });

  it('leaves a request its caller can abort to that caller', async () => {
    const caller = new AbortController();
    const timeout = vi.spyOn(AbortSignal, 'timeout');

    const request = fetchWithTimeout(URL_ASKED, { signal: caller.signal });
    caller.abort(new Error('superseded'));

    await expect(request).rejects.toThrow('superseded');
    expect(timeout).not.toHaveBeenCalled();
  });
});
