// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  readSuggestionsLeft,
  type SuggestionsLeft,
} from '../../data/suggestionsLeft';
import { useSuggestionQuota } from './useSuggestionQuota';

vi.mock('../../data/suggestionsLeft', () => ({ readSuggestionsLeft: vi.fn() }));

const NOON = Date.parse('2026-12-24T12:00:00Z');
const MIDNIGHT = Date.parse('2026-12-25T00:00:00Z');
const NEXT_MIDNIGHT = Date.parse('2026-12-26T00:00:00Z');
const MARGIN_MS = 5_000;

const answers = (left: SuggestionsLeft) =>
  vi.mocked(readSuggestionsLeft).mockResolvedValue({ data: left, error: null });

const left = (count: number, startsAgain = MIDNIGHT) => ({
  kind: 'left',
  owner: 'account',
  count,
  startsAgain,
});
const spent = (owner: 'account' | 'everyone', startsAgain = MIDNIGHT) => ({
  kind: 'spent',
  owner,
  startsAgain,
});

/** Rendered, with its first read answered. */
async function renderQuota(enabled = true) {
  const rendered = renderHook((on: boolean) => useSuggestionQuota(on), {
    initialProps: enabled,
  });
  await act(async () => {});
  return rendered;
}
const passTime = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const wakeAt = (time: number) =>
  act(async () => {
    vi.setSystemTime(time);
    document.dispatchEvent(new Event('visibilitychange'));
  });

beforeEach(() => {
  vi.useFakeTimers({ now: NOON });
  sessionStorage.clear();
  vi.mocked(readSuggestionsLeft).mockReset();
  answers({ account: 87, everyone: 412 });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('useSuggestionQuota', () => {
  it('claims nothing until the count is there', async () => {
    const answer =
      Promise.withResolvers<Awaited<ReturnType<typeof readSuggestionsLeft>>>();
    vi.mocked(readSuggestionsLeft).mockReturnValue(answer.promise);
    const { result } = await renderQuota();
    expect(result.current.quota).toEqual({ kind: 'loading' });
    expect(vi.getTimerCount()).toBe(0);

    await act(async () =>
      answer.resolve({ data: { account: 87, everyone: 412 }, error: null }),
    );

    expect(result.current.quota).toEqual(left(87));
    expect(readSuggestionsLeft).toHaveBeenCalledOnce();
  });

  it('asks nothing while suggestions are off, not even on a new day, and asks once they are on', async () => {
    const { result, rerender } = await renderQuota(false);
    await wakeAt(NEXT_MIDNIGHT);
    await passTime(2 * 86_400_000);
    expect(readSuggestionsLeft).not.toHaveBeenCalled();
    expect(result.current.quota).toEqual({ kind: 'loading' });

    rerender(true);
    await act(async () => {});

    expect(result.current.quota).toMatchObject({ kind: 'left', count: 87 });
  });

  it('stops watching for the new day once suggestions are turned off or it is left', async () => {
    const { rerender, unmount } = await renderQuota();
    rerender(false);
    await wakeAt(NEXT_MIDNIGHT);
    await passTime(MARGIN_MS);
    expect(readSuggestionsLeft).toHaveBeenCalledOnce();

    rerender(true);
    await act(async () => {});
    expect(readSuggestionsLeft).toHaveBeenCalledTimes(2);
    unmount();
    await wakeAt(NEXT_MIDNIGHT + 86_400_000);
    await passTime(MARGIN_MS);

    expect(readSuggestionsLeft).toHaveBeenCalledTimes(2);
  });

  it('knows no number when the read fails, and logs why', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('offline');
    vi.mocked(readSuggestionsLeft).mockResolvedValue({ data: null, error });

    const { result } = await renderQuota();

    expect(result.current.quota).toEqual({
      kind: 'unknown',
      startsAgain: MIDNIGHT,
    });
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'reading the suggestions left today failed',
      error,
    );
  });

  it('hands a fresh count to whoever asks for one, and shows it', async () => {
    const { result } = await renderQuota();
    answers({ account: 0, everyone: 412 });

    let refreshed: unknown;
    await act(async () => {
      refreshed = await result.current.refresh();
    });

    expect(refreshed).toEqual(spent('account'));
    expect(result.current.quota).toEqual(spent('account'));
  });

  it.each([
    ['read', () => answers({ account: 0, everyone: 0 }), () => {}],
    [
      'said by the function',
      () => {},
      (quota: ReturnType<typeof useSuggestionQuota>) =>
        quota.markSpent('account', NOON),
    ],
  ])(
    'keeps a used-up day that was %s when the next read fails, until midnight UTC',
    async (_, before, after) => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      before();
      const { result } = await renderQuota();
      act(() => after(result.current));
      vi.mocked(readSuggestionsLeft).mockResolvedValue({
        data: null,
        error: new Error('offline'),
      });

      let refreshed: unknown;
      await act(async () => {
        refreshed = await result.current.refresh();
      });
      expect(refreshed).toEqual(spent('account'));
      expect(result.current.quota).toEqual(spent('account'));

      await passTime(MIDNIGHT - NOON + MARGIN_MS);
      expect(result.current.quota).toEqual({
        kind: 'unknown',
        startsAgain: NEXT_MIDNIGHT,
      });
    },
  );

  it('keeps the newest count when an older one arrives late', async () => {
    const older =
      Promise.withResolvers<Awaited<ReturnType<typeof readSuggestionsLeft>>>();
    const { result } = await renderQuota();
    vi.mocked(readSuggestionsLeft).mockReturnValueOnce(older.promise);
    answers({ account: 85, everyone: 412 });

    await act(async () => {
      void result.current.refresh();
      await result.current.refresh();
      older.resolve({ data: { account: 86, everyone: 412 }, error: null });
    });

    expect(result.current.quota).toEqual(left(85));
  });

  it('fills up when midnight UTC passes with it open, and again the day after', async () => {
    answers({ account: 0, everyone: 412 });
    const { result } = await renderQuota();
    expect(result.current.quota).toEqual(spent('account'));
    answers({ account: 100, everyone: 600 });

    await passTime(MIDNIGHT - NOON + MARGIN_MS - 1);
    expect(readSuggestionsLeft).toHaveBeenCalledOnce();
    await passTime(1);
    expect(result.current.quota).toEqual(left(100, NEXT_MIDNIGHT));

    answers({ account: 99, everyone: 600 });
    await passTime(NEXT_MIDNIGHT - MIDNIGHT);
    expect(result.current.quota).toMatchObject({ count: 99 });
  });

  it('looks at the clock when a sleeping phone wakes, and asks only on a new day', async () => {
    const { result } = await renderQuota();
    await wakeAt(MIDNIGHT - 1);
    expect(readSuggestionsLeft).toHaveBeenCalledOnce();

    answers({ account: 100, everyone: 600 });
    await wakeAt(MIDNIGHT);

    expect(result.current.quota).toEqual(left(100, NEXT_MIDNIGHT));
  });

  it('takes a refusal of the account’s day as said, dropping a count still on its way', async () => {
    const { result } = await renderQuota();
    await act(async () => {
      void result.current.refresh();
      result.current.markSpent('account', NOON);
    });
    expect(result.current.quota).toEqual(spent('account'));

    // Another account in this tab has its own hundred.
    expect(sessionStorage).toHaveLength(0);
  });

  it('remembers that everyone’s day is used up, in this tab and without asking, until midnight UTC', async () => {
    const first = await renderQuota();
    act(() => first.result.current.markSpent('everyone', NOON));
    expect(first.result.current.quota).toEqual(spent('everyone'));
    expect(sessionStorage.getItem('suggestionsSpentUntil')).toBe(
      String(MIDNIGHT),
    );
    first.unmount();
    vi.mocked(readSuggestionsLeft).mockClear();

    const second = await renderQuota();
    expect(second.result.current.quota).toEqual(spent('everyone'));
    expect(readSuggestionsLeft).not.toHaveBeenCalled();

    answers({ account: 100, everyone: 600 });
    await passTime(MIDNIGHT - NOON + MARGIN_MS);
    expect(second.result.current.quota).toEqual(left(100, NEXT_MIDNIGHT));
  });

  it('reads a refusal that crossed midnight as yesterday’s', async () => {
    const { result } = await renderQuota();
    answers({ account: 100, everyone: 600 });
    vi.setSystemTime(MIDNIGHT + 1);

    act(() => result.current.markSpent('everyone', MIDNIGHT - 1));
    await passTime(MARGIN_MS);

    expect(result.current.quota).toEqual(left(100, NEXT_MIDNIGHT));
  });
});
