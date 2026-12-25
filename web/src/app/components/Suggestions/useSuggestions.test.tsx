// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  askForSuggestion,
  type Suggestion,
  type SuggestionOutcome,
} from '../../data/suggestions';
import { suggestFromSimilar } from './suggestFromSimilar';
import type { SuggestionQuota } from './suggestionQuota';
import type { PermissionState } from './useSuggestionPermission';
import { useSuggestions, type SuggestionRequest } from './useSuggestions';

vi.mock('../../data/suggestions', () => ({ askForSuggestion: vi.fn() }));
vi.mock('./suggestFromSimilar', () => ({ suggestFromSimilar: vi.fn() }));

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });
const request = (
  uses: Partial<SuggestionRequest['uses']> = {},
): SuggestionRequest => ({
  loadPhoto: async () => photo,
  categoryId: 'coins',
  collection: 'Coins',
  tags: ['Silver'],
  language: 'en',
  uses: { similar: true, read: true, ...uses },
});

const suggestion = (tag: string): Suggestion => ({
  title: null,
  other_titles: [],
  place: null,
  tags: [tag],
  text: null,
});
const answered = (tag: string): SuggestionOutcome => ({
  kind: 'answered',
  suggestion: suggestion(tag),
});

const IDLE = { kind: 'idle' };
const WORKING = { kind: 'working', download: 'none' };

type Hook = { current: ReturnType<typeof useSuggestions> };
const start = (result: Hook, asked = request()) =>
  act(async () => result.current.suggest(asked));

const LEFT: SuggestionQuota = {
  kind: 'left',
  owner: 'account',
  count: 87,
  startsAgain: 0,
};
const quota = {
  quota: LEFT,
  refresh: vi.fn<() => Promise<SuggestionQuota>>(),
  markSpent: vi.fn(),
};

const permission = {
  permission: 'allowed' as const,
  check: vi.fn<() => Promise<PermissionState>>(),
  markRefused: vi.fn(),
};
const render = () => renderHook(() => useSuggestions({ quota, permission }));

let similar: PromiseWithResolvers<Suggestion>[];
let read: PromiseWithResolvers<SuggestionOutcome>[];

/** Each question waits until the test answers it, in the order they were asked. */
beforeEach(() => {
  similar = [];
  read = [];
  quota.refresh.mockReset().mockResolvedValue(LEFT);
  quota.markSpent.mockReset();
  permission.check.mockReset().mockResolvedValue('allowed');
  permission.markRefused.mockReset();
  vi.mocked(suggestFromSimilar)
    .mockReset()
    .mockImplementation(() => {
      const pending = Promise.withResolvers<Suggestion>();
      similar.push(pending);
      return pending.promise;
    });
  vi.mocked(askForSuggestion)
    .mockReset()
    .mockImplementation(() => {
      const pending = Promise.withResolvers<SuggestionOutcome>();
      read.push(pending);
      return pending.promise;
    });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useSuggestions', () => {
  it('asks nothing by itself', () => {
    const { result } = render();

    expect(result.current.sources).toEqual({ similar: IDLE, read: IDLE });
    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(suggestFromSimilar).not.toHaveBeenCalled();
  });

  it('asks both at once and shows each answer as it comes', async () => {
    const { result } = render();
    const asked = request();

    await start(result, asked);
    expect(result.current.sources).toEqual({ similar: WORKING, read: WORKING });
    expect(askForSuggestion).toHaveBeenCalledExactlyOnceWith(
      { ...asked, photo },
      expect.any(AbortSignal),
    );
    expect(suggestFromSimilar).toHaveBeenCalledExactlyOnceWith(
      { photo, categoryId: 'coins' },
      {
        signal: expect.any(AbortSignal) as AbortSignal,
        onProgress: expect.any(Function) as () => void,
      },
    );

    await act(async () => read[0].resolve(answered('Empire')));
    expect(result.current.sources).toEqual({
      similar: WORKING,
      read: answered('Empire'),
    });

    await act(async () => similar[0].resolve(suggestion('Silver')));
    expect(result.current.sources).toEqual({
      similar: answered('Silver'),
      read: answered('Empire'),
    });
  });

  it('tells how far the lookup’s model has come, whatever the other source does', async () => {
    const { result } = render();
    await start(result);
    const [, { onProgress }] = vi.mocked(suggestFromSimilar).mock.calls[0];
    await act(async () => read[0].resolve(answered('Empire')));

    act(() => onProgress({ loaded: 6, total: 24 }));

    expect(result.current.sources).toEqual({
      similar: { kind: 'working', download: { loaded: 6, total: 24 } },
      read: answered('Empire'),
    });
  });

  it('sends no photo while only the lookup is on', async () => {
    const { result } = render();

    await start(result, request({ read: false }));

    expect(result.current.sources).toEqual({ similar: WORKING, read: IDLE });
    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(quota.refresh).not.toHaveBeenCalled();
    expect(permission.check).not.toHaveBeenCalled();
  });

  it('compares nothing while the lookup is off', async () => {
    const { result } = render();

    await start(result, request({ similar: false }));

    expect(result.current.sources).toEqual({ similar: IDLE, read: WORKING });
    expect(suggestFromSimilar).not.toHaveBeenCalled();
  });

  it('keeps what one source found when the other fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = render();
    const broken = new Error('no model');

    await start(result);
    await act(async () => similar[0].reject(broken));
    await act(async () => read[0].resolve(answered('Empire')));

    expect(result.current.sources).toEqual({
      similar: { kind: 'failed', failure: 'not_compared' },
      read: answered('Empire'),
    });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'Comparing with similar entries failed',
      broken,
    );
  });

  it('reads an unexpected failure to ask as no answer', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = render();
    const broken = new Error('no storage');

    await start(result, request({ similar: false }));
    await act(async () => read[0].reject(broken));

    expect(result.current.sources.read).toEqual({
      kind: 'failed',
      failure: 'no_answer',
    });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'Asking for a suggestion failed',
      broken,
    );
  });

  it('loads the photo once per request, and leaves its own entry out of the comparison', async () => {
    const loadPhoto = vi.fn(async () => photo);
    const { result } = render();

    await start(result, { ...request(), loadPhoto, entryId: 'entry-1' });

    expect(loadPhoto).toHaveBeenCalledOnce();
    expect(suggestFromSimilar).toHaveBeenCalledExactlyOnceWith(
      { photo, categoryId: 'coins', entryId: 'entry-1' },
      expect.anything(),
    );
  });

  it('says of both sources that a photo would not load, asking neither', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = render();
    const gone = new Error('not found');

    await start(result, {
      ...request(),
      loadPhoto: () => Promise.reject(gone),
    });

    const failure = { kind: 'failed', failure: 'photo_not_loaded' };
    expect(result.current.sources).toEqual({ similar: failure, read: failure });
    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(suggestFromSimilar).not.toHaveBeenCalled();
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'The photo to suggest from could not be loaded',
      gone,
    );
  });

  it.each([
    ['asked afresh', { read: true }, 'unknown', 'no_access'],
    ['known already', { read: false }, 'no_access', 'unknown'],
  ] as const)(
    'leaves a photo kept back with the access to the message about that (%s)',
    async (_, uses, known, answer) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      permission.check.mockResolvedValue(answer);
      const { result } = renderHook(() =>
        useSuggestions({
          quota,
          permission: { ...permission, permission: known },
        }),
      );

      await start(result, {
        ...request(uses),
        loadPhoto: () => Promise.reject(new Error('not found')),
      });

      expect(permission.check).toHaveBeenCalledTimes(uses.read ? 1 : 0);
      expect(result.current.sources).toEqual({ similar: IDLE, read: IDLE });
      expect(askForSuggestion).not.toHaveBeenCalled();
    },
  );

  it('still says that a photo would not load where only a switch is off', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    permission.check.mockResolvedValue('owner_off');
    const { result } = render();

    await start(result, {
      ...request(),
      loadPhoto: () => Promise.reject(new Error('not found')),
    });

    const failure = { kind: 'failed', failure: 'photo_not_loaded' };
    expect(result.current.sources).toEqual({ similar: failure, read: failure });
  });

  it('asks neither source once left while the photo loads', async () => {
    const loaded = Promise.withResolvers<File>();
    const { result, unmount } = render();
    await start(result, { ...request(), loadPhoto: () => loaded.promise });
    expect(result.current.sources).toEqual({ similar: WORKING, read: WORKING });

    unmount();
    await act(async () => loaded.resolve(photo));

    expect(permission.check).not.toHaveBeenCalled();
    expect(suggestFromSimilar).not.toHaveBeenCalled();
  });

  it('drops the last answers and abandons what still runs when asked again', async () => {
    const { result } = render();
    await start(result);
    await act(async () => read[0].resolve(answered('Empire')));
    const [, first] = vi.mocked(suggestFromSimilar).mock.calls[0];

    await start(result);
    expect(first.signal.aborted).toBe(true);
    act(() => first.onProgress({ loaded: 6, total: 24 }));
    expect(result.current.sources).toEqual({ similar: WORKING, read: WORKING });

    await act(async () => similar[0].resolve(suggestion('late')));
    expect(result.current.sources.similar).toEqual(WORKING);
    await act(async () => similar[1].resolve(suggestion('Silver')));
    expect(result.current.sources.similar).toEqual(answered('Silver'));
  });

  it('abandons both sources when left, and logs nothing of it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result, unmount } = render();
    await start(result);
    const [, readSignal] = vi.mocked(askForSuggestion).mock.calls[0];
    const [, { signal: similarSignal }] =
      vi.mocked(suggestFromSimilar).mock.calls[0];
    expect(readSignal.aborted).toBe(false);

    unmount();
    await act(async () => {
      read[0].reject(readSignal.reason);
      similar[0].reject(similarSignal.reason);
    });

    expect(readSignal.aborted).toBe(true);
    expect(similarSignal.aborted).toBe(true);
    expect(log).not.toHaveBeenCalled();
  });

  it.each(['off', 'owner_off', 'no_access'] as const)(
    'sends no photo when it turns out to be refused (%s), and goes on comparing',
    async (blocker) => {
      permission.check.mockResolvedValue(blocker);
      const { result } = render();

      await start(result);

      expect(askForSuggestion).not.toHaveBeenCalled();
      expect(result.current.sources).toEqual({ similar: WORKING, read: IDLE });
    },
  );

  it('sends no photo while it cannot be asked whether it may', async () => {
    permission.check.mockResolvedValue('unknown');
    const { result } = render();

    await start(result, request({ similar: false }));

    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(result.current.sources.read).toEqual({
      kind: 'failed',
      failure: 'no_answer',
    });
  });

  it('leaves a refusal for the collection to the message about it', async () => {
    const { result } = render();
    await start(result, request({ similar: false }));

    await act(async () =>
      read[0].resolve({ kind: 'blocked', blocker: 'owner_off' }),
    );

    expect(permission.markRefused).toHaveBeenCalledExactlyOnceWith('owner_off');
    expect(quota.refresh).toHaveBeenCalledOnce();
    expect(result.current.sources.read).toEqual(IDLE);
  });

  it('sends no photo when the day turns out to be used up, and goes on comparing', async () => {
    quota.refresh.mockResolvedValue({
      kind: 'spent',
      owner: 'everyone',
      startsAgain: 0,
    });
    const { result } = render();

    await start(result);

    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(result.current.sources).toEqual({ similar: WORKING, read: IDLE });
  });

  it('counts afresh before each request and after its answer', async () => {
    const { result } = render();

    await start(result);
    expect(quota.refresh).toHaveBeenCalledTimes(1);
    await act(async () => read[0].resolve(answered('Empire')));
    expect(quota.refresh).toHaveBeenCalledTimes(2);

    await start(result);
    await act(async () =>
      read[1].resolve({ kind: 'failed', failure: 'no_answer' }),
    );
    expect(quota.refresh).toHaveBeenCalledTimes(4);
    expect(quota.markSpent).not.toHaveBeenCalled();
  });

  it('leaves a refusal for the day to the quota’s own message', async () => {
    const askedAt = Date.parse('2026-12-24T12:00:00Z');
    const clock = vi.spyOn(Date, 'now').mockReturnValue(askedAt);
    const { result } = render();
    await start(result, request({ similar: false }));
    clock.mockReturnValue(askedAt + 1);

    await act(async () =>
      read[0].resolve({ kind: 'spent', owner: 'everyone' }),
    );

    expect(quota.markSpent).toHaveBeenCalledExactlyOnceWith(
      'everyone',
      askedAt,
    );
    expect(quota.refresh).toHaveBeenCalledOnce();
    expect(result.current.sources.read).toEqual(IDLE);
  });
});
