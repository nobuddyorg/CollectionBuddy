import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchWithTimeout } from './fetchWithTimeout';

const URL_ASKED = 'https://example.supabase.co/storage/v1/object/item-images/a';

/** A server that takes the request and never answers: only the request's own signal can end it. */
const neverAnswers = vi.fn<typeof fetch>(
  (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () =>
        reject(init.signal?.reason as Error),
      );
    }),
);

describe('fetchWithTimeout', () => {
  beforeEach(() => vi.stubGlobal('fetch', neverAnswers));

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('ends a request that is never answered, two minutes in', async () => {
    const limit = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(limit.signal);

    const request = fetchWithTimeout(URL_ASKED, { method: 'POST' });
    limit.abort(new DOMException('timed out', 'TimeoutError'));

    await expect(request).rejects.toThrow('timed out');
    expect(timeout).toHaveBeenCalledExactlyOnceWith(120_000);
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
