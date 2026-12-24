// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  askForSuggestion,
  type Suggestion,
  type SuggestionOutcome,
} from '../../data/suggestions';
import { claimUserData } from '../../userData';
import { suggestFromSimilar } from './suggestFromSimilar';
import type { SuggestionQuota } from './suggestionQuota';
import { suggestionStorageKey } from './useSuggestionPreference';
import { useSuggestions, type SuggestionRequest } from './useSuggestions';

vi.mock('../../data/suggestions', () => ({ askForSuggestion: vi.fn() }));
vi.mock('./suggestFromSimilar', () => ({ suggestFromSimilar: vi.fn() }));

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });
const request = (
  uses: Partial<SuggestionRequest['uses']> = {},
): SuggestionRequest => ({
  photo,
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
const WORKING = { kind: 'working' };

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

let similar: PromiseWithResolvers<Suggestion>[];
let read: PromiseWithResolvers<SuggestionOutcome>[];

/** Each question waits until the test answers it, in the order they were asked. */
beforeEach(() => {
  similar = [];
  read = [];
  quota.refresh.mockReset().mockResolvedValue(LEFT);
  quota.markSpent.mockReset();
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
    const { result } = renderHook(() => useSuggestions(quota));

    expect(result.current.sources).toEqual({ similar: IDLE, read: IDLE });
    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(suggestFromSimilar).not.toHaveBeenCalled();
  });

  it('asks both at once and shows each answer as it comes', async () => {
    const { result } = renderHook(() => useSuggestions(quota));
    const asked = request();

    await start(result, asked);
    expect(result.current.sources).toEqual({ similar: WORKING, read: WORKING });
    expect(askForSuggestion).toHaveBeenCalledExactlyOnceWith(
      asked,
      expect.any(AbortSignal),
    );
    expect(suggestFromSimilar).toHaveBeenCalledExactlyOnceWith(
      { photo, categoryId: 'coins' },
      expect.any(AbortSignal),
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

  it('sends no photo while only the lookup is on', async () => {
    const { result } = renderHook(() => useSuggestions(quota));

    await start(result, request({ read: false }));

    expect(result.current.sources).toEqual({ similar: WORKING, read: IDLE });
    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(quota.refresh).not.toHaveBeenCalled();
  });

  it('compares nothing while the lookup is off', async () => {
    const { result } = renderHook(() => useSuggestions(quota));

    await start(result, request({ similar: false }));

    expect(result.current.sources).toEqual({ similar: IDLE, read: WORKING });
    expect(suggestFromSimilar).not.toHaveBeenCalled();
  });

  it('keeps what one source found when the other fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useSuggestions(quota));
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
    const { result } = renderHook(() => useSuggestions(quota));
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

  it('drops the last answers and abandons what still runs when asked again', async () => {
    const { result } = renderHook(() => useSuggestions(quota));
    await start(result);
    await act(async () => read[0].resolve(answered('Empire')));
    const [, firstSignal] = vi.mocked(suggestFromSimilar).mock.calls[0];

    await start(result);
    expect(firstSignal.aborted).toBe(true);
    expect(result.current.sources).toEqual({ similar: WORKING, read: WORKING });

    await act(async () => similar[0].resolve(suggestion('late')));
    expect(result.current.sources.similar).toEqual(WORKING);
    await act(async () => similar[1].resolve(suggestion('Silver')));
    expect(result.current.sources.similar).toEqual(answered('Silver'));
  });

  it('abandons both sources when left, and logs nothing of it', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result, unmount } = renderHook(() => useSuggestions(quota));
    await start(result);
    const [, readSignal] = vi.mocked(askForSuggestion).mock.calls[0];
    const [, similarSignal] = vi.mocked(suggestFromSimilar).mock.calls[0];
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

  describe('when suggestions are turned off in another tab', () => {
    const setting = suggestionStorageKey('uid-1');
    const turnOff = () =>
      act(async () => {
        localStorage.removeItem(setting);
        window.dispatchEvent(new Event('storage'));
      });

    beforeEach(() => {
      claimUserData('uid-1');
      localStorage.setItem(setting, 'on');
    });

    afterEach(() => {
      localStorage.clear();
    });

    it('withdraws the photo on its way, and goes on comparing', async () => {
      const count = Promise.withResolvers<SuggestionQuota>();
      quota.refresh.mockReturnValueOnce(count.promise);
      const { result } = renderHook(() => useSuggestions(quota));
      await start(result);

      await turnOff();
      await act(async () => count.resolve(LEFT));

      const [, readSignal] = vi.mocked(askForSuggestion).mock.calls[0];
      expect(readSignal.aborted).toBe(true);
      const [, similarSignal] = vi.mocked(suggestFromSimilar).mock.calls[0];
      expect(similarSignal.aborted).toBe(false);
      await act(async () => {
        read[0].reject(readSignal.reason);
        similar[0].resolve(suggestion('Silver'));
      });
      expect(result.current.sources).toEqual({
        similar: answered('Silver'),
        read: IDLE,
      });
    });

    it('keeps an answer that has arrived', async () => {
      const { result } = renderHook(() => useSuggestions(quota));
      await start(result, request({ similar: false }));
      await act(async () => read[0].resolve(answered('Empire')));

      await turnOff();

      expect(result.current.sources.read).toEqual(answered('Empire'));
    });
  });

  it('sends no photo when the day turns out to be used up, and goes on comparing', async () => {
    quota.refresh.mockResolvedValue({
      kind: 'spent',
      owner: 'everyone',
      startsAgain: 0,
    });
    const { result } = renderHook(() => useSuggestions(quota));

    await start(result);

    expect(askForSuggestion).not.toHaveBeenCalled();
    expect(result.current.sources).toEqual({ similar: WORKING, read: IDLE });
  });

  it('counts afresh before each request and after its answer', async () => {
    const { result } = renderHook(() => useSuggestions(quota));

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
    const { result } = renderHook(() => useSuggestions(quota));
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
