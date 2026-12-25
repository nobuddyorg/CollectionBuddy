import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  optIntoSuggestions,
  optOutOfSuggestions,
  readSuggestionOptIn,
  readSuggestionPermission,
} from './suggestionOptIn';

/** The real client with a fake network, so what each call asks of PostgREST is supabase-js's own. */
function databaseAnswers(status: number, body: unknown) {
  const asked: {
    method: string;
    url: string;
    body: unknown;
    prefer: string;
  }[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      asked.push({
        method: init.method!,
        url: url.replace('https://example.supabase.co/rest/v1/', ''),
        body: init.body ? JSON.parse(init.body as string) : undefined,
        prefer: new Headers(init.headers).get('prefer') ?? '',
      });
      return body === undefined
        ? new Response(null, { status })
        : Response.json(body, { status });
    }),
  );
  return asked;
}

const REFUSED = { code: '42501', message: 'permission denied' };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('readSuggestionOptIn', () => {
  it.each([
    [[{ user_id: 'uid-1' }], true],
    [[], false],
  ])('reads %j as %s', async (rows, optedIn) => {
    const asked = databaseAnswers(200, rows);

    expect(await readSuggestionOptIn('uid-1')).toEqual({
      data: optedIn,
      error: null,
    });
    expect(asked).toMatchObject([
      {
        method: 'GET',
        url: 'suggestion_opt_ins?select=user_id&user_id=eq.uid-1',
      },
    ]);
  });

  it('hands a refusal on', async () => {
    databaseAnswers(403, REFUSED);

    expect(await readSuggestionOptIn('uid-1')).toEqual({
      data: null,
      error: expect.objectContaining(REFUSED) as unknown,
    });
  });
});

describe('turning suggestions on and off', () => {
  it('adds the account’s row, and takes one already there for a success', async () => {
    const asked = databaseAnswers(201, undefined);

    expect(await optIntoSuggestions('uid-1')).toEqual({ error: null });

    expect(asked).toMatchObject([
      { method: 'POST', body: { user_id: 'uid-1' } },
    ]);
    expect(asked[0].url).toMatch(/^suggestion_opt_ins/);
    expect(asked[0].prefer).toContain('resolution=ignore-duplicates');
  });

  it('removes that row and no other', async () => {
    const asked = databaseAnswers(204, undefined);

    expect(await optOutOfSuggestions('uid-1')).toEqual({ error: null });

    expect(asked).toMatchObject([
      { method: 'DELETE', url: 'suggestion_opt_ins?user_id=eq.uid-1' },
    ]);
  });

  it.each([
    ['on', optIntoSuggestions],
    ['off', optOutOfSuggestions],
  ])('hands a refusal to turn them %s on', async (_, change) => {
    databaseAnswers(403, REFUSED);

    expect(await change('uid-1')).toEqual({
      error: expect.objectContaining(REFUSED) as unknown,
    });
  });
});

describe('readSuggestionPermission', () => {
  it.each([
    [null, 'allowed'],
    ['off', 'off'],
    ['owner_off', 'owner_off'],
    ['no_access', 'no_access'],
  ])('reads %s as %s', async (blocker, permission) => {
    const asked = databaseAnswers(200, blocker);

    expect(await readSuggestionPermission({ categoryId: 'coins' })).toEqual({
      data: permission,
      error: null,
    });
    expect(asked).toMatchObject([
      {
        method: 'POST',
        url: 'rpc/suggestion_blocker',
        body: { cat_id: 'coins' },
      },
    ]);
  });

  it('asks about a stored photo by its id, which also names whoever added it', async () => {
    const asked = databaseAnswers(200, 'adder_off');

    expect(
      await readSuggestionPermission({ categoryId: 'coins', photoId: 'front' }),
    ).toEqual({ data: 'adder_off', error: null });
    expect(asked).toMatchObject([
      {
        method: 'POST',
        url: 'rpc/photo_suggestion_blocker',
        body: { cat_id: 'coins', image_id: 'front' },
      },
    ]);
  });

  it('never reads a failure as allowed', async () => {
    databaseAnswers(403, REFUSED);

    expect(await readSuggestionPermission({ categoryId: 'coins' })).toEqual({
      data: null,
      error: expect.objectContaining(REFUSED) as unknown,
    });
  });
});

describe('a database that stalls', () => {
  it.each([
    ['readSuggestionOptIn', readSuggestionOptIn],
    ['optIntoSuggestions', optIntoSuggestions],
    ['optOutOfSuggestions', optOutOfSuggestions],
    [
      'readSuggestionPermission',
      (categoryId: string) => readSuggestionPermission({ categoryId }),
    ],
  ])('is given up on after ten seconds by %s', async (_, ask) => {
    const limit = new AbortController();
    const timeout = vi
      .spyOn(AbortSignal, 'timeout')
      .mockReturnValue(limit.signal);
    vi.stubGlobal(
      'fetch',
      vi.fn((__: unknown, { signal }: { signal: AbortSignal }) => {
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

    expect((await ask('id')).error).toMatchObject({
      message: expect.stringContaining('took too long') as string,
    });
    expect(timeout).toHaveBeenCalledExactlyOnceWith(10_000);
  });
});
