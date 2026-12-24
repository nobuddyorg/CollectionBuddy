import { afterEach, describe, expect, it, vi } from 'vitest';

import { supabase } from '../supabase';
import { readSuggestionsLeft } from './suggestionsLeft';

function mockLeft(answer: { data: unknown; error: unknown }) {
  const query = {
    abortSignal: () => query,
    single: vi.fn().mockResolvedValue(answer),
  };
  const rpc = vi.fn().mockReturnValue(query);
  vi.spyOn(supabase, 'rpc').mockImplementation(rpc);
  return rpc;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('readSuggestionsLeft', () => {
  it('answers with what is left for the account and for everyone', async () => {
    const rpc = mockLeft({
      data: { account_left: 87, everyone_left: 412 },
      error: null,
    });

    expect(await readSuggestionsLeft()).toEqual({
      data: { account: 87, everyone: 412 },
      error: null,
    });
    expect(rpc).toHaveBeenCalledWith('suggestions_left');
  });

  it('gives up on a count that stalls after five seconds', async () => {
    const limit = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(limit.signal);
    vi.stubGlobal(
      'fetch',
      vi.fn((_: unknown, { signal }: { signal: AbortSignal }) => {
        const stalled = Promise.withResolvers<Response>();
        signal.addEventListener('abort', () =>
          stalled.reject(signal.reason as Error),
        );
        // Aborted once the request is under way, as the real limit would.
        queueMicrotask(() =>
          limit.abort(new DOMException('took too long', 'TimeoutError')),
        );
        return stalled.promise;
      }),
    );

    expect(await readSuggestionsLeft()).toMatchObject({
      data: null,
      error: { message: expect.stringContaining('took too long') as string },
    });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(5_000);
  });

  it('hands a refusal on', async () => {
    const error = new Error('offline');
    mockLeft({ data: null, error });

    expect(await readSuggestionsLeft()).toEqual({ data: null, error });
  });
});
