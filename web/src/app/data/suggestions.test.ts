import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { compressPhoto } from '../lib/imageCompression';
import { supabase } from '../supabase';
import { askForSuggestion, type Suggestion } from './suggestions';

vi.mock('../lib/imageCompression', () => ({ compressPhoto: vi.fn() }));

const photo = new File(['a large photo'], 'aunt-erna.jpg', {
  type: 'image/jpeg',
});
const reduced = new File(['small'], 'aunt-erna.jpg', { type: 'image/webp' });
const suggestion: Suggestion = {
  title: 'Wilhelm II 1913',
  other_titles: ['Imperial eagle'],
  place: 'Berlin',
  tags: ['Silver'],
  text: '5 MARK',
};

/** The real client with a fake network, so what is sent and how a status reads are supabase-js's own. */
function functionAnswers(answer: () => Response | Promise<Response>) {
  const network = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    void url;
    void init;
    return answer();
  });
  vi.stubGlobal('fetch', network);
  return network;
}

const refusal = (status: number, body: unknown) => () =>
  Response.json(body, { status });

const ask = (
  tags: string[] = ['Silver'],
  signal: AbortSignal = new AbortController().signal,
) =>
  askForSuggestion(
    { photo, categoryId: 'cat-1', collection: 'Coins', tags, language: 'en' },
    signal,
  );

/** Why a request is abandoned. */
const LEFT = new Error('the form was closed');

const silenceConsole = () =>
  vi.spyOn(console, 'error').mockImplementation(() => {});

beforeEach(() => {
  vi.mocked(compressPhoto).mockReset();
  vi.mocked(compressPhoto).mockResolvedValue(reduced);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('askForSuggestion', () => {
  it('sends the reduced photo without its file name, the collection, its tags and the language', async () => {
    const network = functionAnswers(() => Response.json(suggestion));

    expect(await ask()).toEqual({ kind: 'answered', suggestion });

    expect(compressPhoto).toHaveBeenCalledExactlyOnceWith(photo, {
      maxWidthOrHeight: 1000,
    });
    const [url, init] = network.mock.calls[0];
    expect(url).toBe('https://example.supabase.co/functions/v1/suggest');
    const body = init!.body as FormData;
    const sentPhoto = body.get('photo') as File;
    expect(await sentPhoto.text()).toBe('small');
    expect(sentPhoto.name).toBe('photo');
    expect([...body.keys()].sort()).toEqual([
      'category',
      'collection',
      'language',
      'photo',
      'tags',
    ]);
    expect(body.get('category')).toBe('cat-1');
    expect(body.get('collection')).toBe('Coins');
    expect(body.get('tags')).toBe('["Silver"]');
    expect(body.get('language')).toBe('en');
  });

  it('sends no more than the hundred most used tags', async () => {
    const network = functionAnswers(() => Response.json(suggestion));
    const tags = Array.from({ length: 101 }, (_, n) => `tag${n}`);

    await ask(tags);

    const body = network.mock.calls[0][1]!.body as FormData;
    expect(JSON.parse(body.get('tags') as string)).toEqual(tags.slice(0, 100));
  });

  it.each([
    ['account_limit', 'account'],
    ['project_limit', 'everyone'],
  ])('reads %s as a spent day, which needs no log', async (error, owner) => {
    const log = silenceConsole();
    functionAnswers(refusal(429, { error }));

    expect(await ask()).toEqual({ kind: 'spent', owner });
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ['switched_off', 'off'],
    ['owner_off', 'owner_off'],
    ['no_access', 'no_access'],
  ])('reads %s as a switch in the way, no log', async (error, blocker) => {
    const log = silenceConsole();
    functionAnswers(refusal(403, { error }));

    expect(await ask()).toEqual({ kind: 'blocked', blocker });
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    [413, 'photo_too_large', 'unreadable_photo'],
    [415, 'unsupported_photo', 'unreadable_photo'],
    [503, 'not_configured', 'unavailable'],
    // The local gateway's answer for a function it does not serve; the hosted one's never reaches the page.
    [404, 'NOT_FOUND', 'unavailable'],
  ])(
    'reads %i %s as %s, which needs no log',
    async (status, error, failure) => {
      const log = silenceConsole();
      functionAnswers(refusal(status, { error }));

      expect(await ask()).toEqual({ kind: 'failed', failure });
      expect(log).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['a refused form', refusal(400, { error: 'bad_request' })],
    ['a session that ended', refusal(401, { error: 'signed_out' })],
    ['a model that failed', refusal(502, { error: 'no_answer' })],
    ['a model that took too long', refusal(504, { error: 'timeout' })],
    ['an empty JSON answer', refusal(500, null)],
    ['a page instead of JSON', () => new Response('<html>', { status: 500 })],
  ])('reads %s as no answer, and logs it', async (_, answer) => {
    const log = silenceConsole();
    functionAnswers(answer);

    expect(await ask()).toEqual({ kind: 'failed', failure: 'no_answer' });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'The photo suggestion got no answer',
      expect.objectContaining({ name: 'FunctionsHttpError' }),
    );
  });

  // Where the function is not deployed, the hosted 404 fails the browser's CORS check, and `fetch` rejects as below.
  it.each([
    [
      'unavailable',
      'a connection that fails',
      new TypeError('Failed to fetch'),
    ],
    [
      'no_answer',
      'the time limit',
      new DOMException('This operation was aborted', 'AbortError'),
    ],
  ])('reads as %s: %s', async (failure, _, error) => {
    const log = silenceConsole();
    functionAnswers(() => Promise.reject(error));

    expect(await ask()).toEqual({ kind: 'failed', failure });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'The photo suggestion got no answer',
      expect.objectContaining({ name: 'FunctionsFetchError' }),
    );
  });

  it('reads an answer that breaks off as no answer', async () => {
    const log = silenceConsole();
    functionAnswers(
      () =>
        new Response('{"title":', {
          headers: { 'Content-Type': 'application/json' },
        }),
    );

    expect(await ask()).toEqual({ kind: 'failed', failure: 'no_answer' });
    expect(log).toHaveBeenCalledOnce();
  });

  it('gives up after 45 seconds', async () => {
    const invoke = vi
      .spyOn(supabase.functions, 'invoke')
      .mockResolvedValue({ data: suggestion, error: null });
    // supabase-js hands out a new functions client on every read, so the spy goes on the one it is given here.
    vi.spyOn(supabase, 'functions', 'get').mockReturnValue({
      invoke,
    } as never);
    const { signal } = new AbortController();

    await ask([], signal);

    expect(invoke).toHaveBeenCalledExactlyOnceWith(
      'suggest',
      expect.objectContaining({ signal, timeout: 45_000 }),
    );
  });

  it('sends nothing when the photo cannot be read', async () => {
    const log = silenceConsole();
    const network = functionAnswers(() => Response.json(suggestion));
    const broken = new Error('not an image');
    vi.mocked(compressPhoto).mockRejectedValue(broken);

    expect(await ask()).toEqual({
      kind: 'failed',
      failure: 'unreadable_photo',
    });
    expect(network).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'The photo to suggest from could not be read',
      broken,
    );
  });

  it('sends nothing once abandoned while the photo was being reduced', async () => {
    const network = functionAnswers(() => Response.json(suggestion));
    const controller = new AbortController();
    vi.mocked(compressPhoto).mockImplementation(async () => {
      controller.abort(LEFT);
      return reduced;
    });

    await expect(ask([], controller.signal)).rejects.toBe(LEFT);
    expect(network).not.toHaveBeenCalled();
  });

  it('ends a request under way once abandoned, and logs nothing', async () => {
    const log = silenceConsole();
    const controller = new AbortController();
    const network = functionAnswers(() => {
      controller.abort(LEFT);
      return Promise.reject(new DOMException('aborted', 'AbortError'));
    });

    await expect(ask([], controller.signal)).rejects.toBe(LEFT);
    expect(network.mock.calls[0][1]!.signal!.aborted).toBe(true);
    expect(log).not.toHaveBeenCalled();
  });
});
