// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { UnindexedPhotograph } from '../../data/fingerprints';
import type { DownloadProgress } from '../../lib/fingerprint';
import type { BackfillProgress } from './backfill';

type IndexOptions = {
  signal: AbortSignal;
  onProgress: (progress: BackfillProgress) => void;
  onModelProgress: (progress: DownloadProgress) => void;
};

const runtime = vi.hoisted(() => ({
  listUnindexed: vi.fn<() => Promise<UnindexedPhotograph[]>>(),
  indexAll:
    vi.fn<
      (
        photographs: UnindexedPhotograph[],
        options: IndexOptions,
      ) => Promise<BackfillProgress>
    >(),
}));
vi.mock('./load', () => ({ loadLookupRuntime: async () => runtime }));

const markLookupModelReady = vi.hoisted(() => vi.fn());
vi.mock('./modelPreload', () => ({ markLookupModelReady }));

import { unindexedLeft, useBackfill } from './useBackfill';

const photograph = (id: string): UnindexedPhotograph => ({
  image_id: id,
  path_full: `owner/${id}.jpg`,
  path_thumb: null,
});
const coins = [photograph('a'), photograph('b'), photograph('c')];
const lastCoin = [photograph('c')];

type Run = {
  photographs: UnindexedPhotograph[];
  options: IndexOptions;
  resolve: (done: BackfillProgress) => void;
  reject: (error: unknown) => void;
};

/** The run waits until the test ends it. */
let run: Run;
function indexingEndsOnCue() {
  runtime.indexAll.mockImplementation(
    (photographs, options) =>
      new Promise((resolve, reject) => {
        run = { photographs, options, resolve, reject };
      }),
  );
}

async function mountCounted(unindexed = coins) {
  runtime.listUnindexed.mockResolvedValueOnce(unindexed);
  const hook = renderHook(() => useBackfill());
  await act(async () => {});
  return hook;
}

async function startIndexing(result: {
  current: ReturnType<typeof useBackfill>;
}) {
  await act(async () => {
    void result.current.indexAll(coins);
  });
}

beforeEach(() => {
  runtime.listUnindexed.mockReset();
  runtime.indexAll.mockReset();
  markLookupModelReady.mockReset();
  indexingEndsOnCue();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('unindexedLeft', () => {
  it('counts the listed photographs, or what a run has still to store', () => {
    expect(
      unindexedLeft({
        kind: 'counted',
        unindexed: coins,
        outcome: { kind: 'none' },
      }),
    ).toBe(3);
    expect(
      unindexedLeft({
        kind: 'indexing',
        progress: { indexed: 4, failed: 1, total: 9 },
        download: 'none',
      }),
    ).toBe(5);
  });

  it('claims none while the count is not known', () => {
    expect(unindexedLeft({ kind: 'counting' })).toBe(0);
    expect(unindexedLeft({ kind: 'countFailed' })).toBe(0);
  });
});

describe('useBackfill', () => {
  describe('counting on open', () => {
    it('counts until the list answers', () => {
      runtime.listUnindexed.mockReturnValue(new Promise(() => {}));

      const { result } = renderHook(() => useBackfill());

      expect(result.current.state).toEqual({ kind: 'counting' });
    });

    it('shows the unindexed photographs, with no run behind them yet', async () => {
      const { result } = await mountCounted();

      expect(result.current.state).toEqual({
        kind: 'counted',
        unindexed: coins,
        outcome: { kind: 'none' },
      });
    });

    it('reports a count that fails and logs why', async () => {
      const error = new Error('offline');
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      runtime.listUnindexed.mockRejectedValueOnce(error);

      const { result } = renderHook(() => useBackfill());
      await act(async () => {});

      expect(result.current.state).toEqual({ kind: 'countFailed' });
      expect(log).toHaveBeenCalledWith(
        'Could not count the unindexed photographs',
        error,
      );
    });
  });

  // React's development double mount closes and reopens the dialog at once.
  it('still counts on request after a remount', async () => {
    runtime.listUnindexed.mockResolvedValue(coins);
    const { result } = renderHook(() => useBackfill(), {
      wrapper: StrictMode,
    });
    await act(async () => {});
    runtime.listUnindexed.mockResolvedValueOnce(lastCoin);

    await act(async () => result.current.recount());

    expect(result.current.state).toEqual({
      kind: 'counted',
      unindexed: lastCoin,
      outcome: { kind: 'none' },
    });
  });

  it('counts again on request, starting from no outcome', async () => {
    const { result } = await mountCounted();
    await startIndexing(result);
    runtime.listUnindexed.mockResolvedValueOnce([]);
    await act(async () => run.resolve({ indexed: 3, failed: 0, total: 3 }));
    let answer: (unindexed: UnindexedPhotograph[]) => void = () => {};
    runtime.listUnindexed.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );

    act(() => result.current.recount());
    expect(result.current.state).toEqual({ kind: 'counting' });

    await act(async () => answer(lastCoin));
    expect(result.current.state).toEqual({
      kind: 'counted',
      unindexed: lastCoin,
      outcome: { kind: 'none' },
    });
  });

  describe('indexing', () => {
    it('indexes the listed photographs, showing progress from none of them', async () => {
      const { result } = await mountCounted();

      await startIndexing(result);

      expect(run.photographs).toBe(coins);
      expect(result.current.state).toEqual({
        kind: 'indexing',
        progress: { indexed: 0, failed: 0, total: 3 },
        download: 'none',
      });
    });

    it('shows each photograph done and the model download alongside', async () => {
      const { result } = await mountCounted();
      await startIndexing(result);

      act(() => run.options.onModelProgress({ loaded: 20, total: 80 }));
      expect(result.current.state).toEqual({
        kind: 'indexing',
        progress: { indexed: 0, failed: 0, total: 3 },
        download: { loaded: 20, total: 80 },
      });

      act(() => run.options.onProgress({ indexed: 1, failed: 1, total: 3 }));
      expect(result.current.state).toEqual({
        kind: 'indexing',
        progress: { indexed: 1, failed: 1, total: 3 },
        download: { loaded: 20, total: 80 },
      });
    });

    it('counts again once the run ends', async () => {
      const { result } = await mountCounted();
      await startIndexing(result);
      runtime.listUnindexed.mockReturnValueOnce(new Promise(() => {}));

      await act(async () => run.resolve({ indexed: 3, failed: 0, total: 3 }));

      expect(result.current.state).toEqual({ kind: 'counting' });
    });

    it('finishes with what it indexed, recounted, and the model marked ready', async () => {
      const { result } = await mountCounted();
      await startIndexing(result);
      runtime.listUnindexed.mockResolvedValueOnce(lastCoin);

      await act(async () => run.resolve({ indexed: 2, failed: 1, total: 3 }));

      expect(result.current.state).toEqual({
        kind: 'counted',
        unindexed: lastCoin,
        outcome: { kind: 'finished', indexed: 2, failed: 1, total: 3 },
      });
      expect(runtime.listUnindexed).toHaveBeenCalledTimes(2);
      expect(markLookupModelReady).toHaveBeenCalledOnce();
    });

    it('reports a run that fails, logs why, and recounts', async () => {
      const error = new Error('storage down');
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { result } = await mountCounted();
      await startIndexing(result);
      runtime.listUnindexed.mockResolvedValueOnce(lastCoin);

      await act(async () => run.reject(error));

      expect(result.current.state).toEqual({
        kind: 'counted',
        unindexed: lastCoin,
        outcome: { kind: 'failed', reason: 'Error: storage down' },
      });
      expect(log).toHaveBeenCalledWith(
        'Indexing the photographs failed',
        error,
      );
      expect(markLookupModelReady).not.toHaveBeenCalled();
    });
  });

  describe('cancel', () => {
    it('stops the run, which ends cancelled and recounted', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { result } = await mountCounted();
      await startIndexing(result);
      runtime.listUnindexed.mockResolvedValueOnce(lastCoin);

      act(() => result.current.cancel());
      expect(run.options.signal.aborted).toBe(true);
      await act(async () => run.reject(new Error('aborted')));

      expect(result.current.state).toEqual({
        kind: 'counted',
        unindexed: lastCoin,
        outcome: { kind: 'cancelled' },
      });
      expect(log).not.toHaveBeenCalled();
    });

    it('ignores what the stopped run reports before it ends', async () => {
      const { result } = await mountCounted();
      await startIndexing(result);
      act(() => result.current.cancel());

      act(() => run.options.onProgress({ indexed: 2, failed: 0, total: 3 }));
      act(() => run.options.onModelProgress({ loaded: 5, total: 80 }));

      expect(result.current.state).toEqual({
        kind: 'indexing',
        progress: { indexed: 0, failed: 0, total: 3 },
        download: 'none',
      });
    });

    it('leaves the next run free to go', async () => {
      const { result } = await mountCounted();
      await startIndexing(result);
      act(() => result.current.cancel());
      runtime.listUnindexed.mockResolvedValueOnce(coins);
      await act(async () => run.reject(new Error('aborted')));

      await startIndexing(result);

      expect(run.options.signal.aborted).toBe(false);
    });
  });

  describe('closing the dialog', () => {
    it('stops the run', async () => {
      const { result, unmount } = await mountCounted();
      await startIndexing(result);

      unmount();

      expect(run.options.signal.aborted).toBe(true);
    });

    it('does not count again once the run has ended', async () => {
      const { result, unmount } = await mountCounted();
      await startIndexing(result);
      unmount();

      await act(async () => run.reject(new Error('aborted')));

      expect(runtime.listUnindexed).toHaveBeenCalledOnce();
    });
  });
});
