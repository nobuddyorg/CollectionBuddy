// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadProgress } from '../../lib/fingerprint';
import type { LookupAnswer } from './lookupRuntime';

type LookUpOptions = {
  signal: AbortSignal;
  onProgress: (progress: DownloadProgress) => void;
};

const lookUp = vi.hoisted(() =>
  vi.fn<(photo: Blob, options: LookUpOptions) => Promise<LookupAnswer>>(),
);
vi.mock('./load', () => ({ loadLookupRuntime: async () => ({ lookUp }) }));

const markLookupModelReady = vi.hoisted(() => vi.fn());
vi.mock('./modelPreload', () => ({ markLookupModelReady }));

import { useLookup } from './useLookup';

const coin = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });
const medal = new File(['jpeg2'], 'medal.jpg', { type: 'image/jpeg' });

const answer: LookupAnswer = { result: { kind: 'nothing' }, photoUrls: {} };
const otherAnswer: LookupAnswer = {
  result: { kind: 'nothing' },
  photoUrls: { 'a/b.jpg': 'https://signed' },
};

type Run = {
  options: LookUpOptions;
  resolve: (answer: LookupAnswer) => void;
  reject: (error: unknown) => void;
};

/** Each lookup waits until the test answers it, in the order they started. */
let runs: Run[] = [];
function lookupsAnswerOnCue() {
  lookUp.mockImplementation(
    (_photo, options) =>
      new Promise((resolve, reject) => runs.push({ options, resolve, reject })),
  );
}

async function start(
  result: { current: ReturnType<typeof useLookup> },
  photo: File,
) {
  await act(async () => {
    void result.current.lookUp(photo);
  });
}

beforeEach(() => {
  runs = [];
  lookUp.mockReset();
  markLookupModelReady.mockReset();
  lookupsAnswerOnCue();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useLookup', () => {
  it('starts out choosing a photo', () => {
    const { result } = renderHook(() => useLookup());

    expect(result.current.state).toEqual({ kind: 'choosing' });
  });

  it('works on the photo, showing the model download as it comes', async () => {
    const { result } = renderHook(() => useLookup());

    await start(result, coin);
    expect(result.current.state).toEqual({
      kind: 'working',
      photo: coin,
      download: 'none',
    });
    expect(lookUp).toHaveBeenCalledWith(coin, expect.anything());

    act(() => runs[0].options.onProgress({ loaded: 10, total: 40 }));
    expect(result.current.state).toEqual({
      kind: 'working',
      photo: coin,
      download: { loaded: 10, total: 40 },
    });
  });

  it('answers, and lets the menu know the model is downloaded', async () => {
    const { result } = renderHook(() => useLookup());
    await start(result, coin);

    await act(async () => runs[0].resolve(answer));

    expect(result.current.state).toEqual({
      kind: 'answered',
      photo: coin,
      answer,
    });
    expect(markLookupModelReady).toHaveBeenCalledOnce();
  });

  it('reports a failed lookup and logs why', async () => {
    const error = new Error('offline');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { result } = renderHook(() => useLookup());
    await start(result, coin);

    await act(async () => runs[0].reject(error));

    expect(result.current.state).toEqual({ kind: 'failed', photo: coin });
    expect(log).toHaveBeenCalledWith('The photo lookup failed', error);
    expect(markLookupModelReady).not.toHaveBeenCalled();
  });

  describe('a new photo', () => {
    it('abandons the lookup under way', async () => {
      const { result } = renderHook(() => useLookup());
      await start(result, coin);

      await start(result, medal);

      expect(runs[0].options.signal.aborted).toBe(true);
      expect(runs[1].options.signal.aborted).toBe(false);
      expect(result.current.state).toEqual({
        kind: 'working',
        photo: medal,
        download: 'none',
      });
    });

    it('ignores what the abandoned lookup reports later', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { result } = renderHook(() => useLookup());
      await start(result, coin);
      await start(result, medal);

      act(() => runs[0].options.onProgress({ loaded: 5, total: 40 }));
      await act(async () => runs[0].resolve(otherAnswer));

      expect(result.current.state).toEqual({
        kind: 'working',
        photo: medal,
        download: 'none',
      });
      expect(markLookupModelReady).not.toHaveBeenCalled();

      await act(async () => runs[1].resolve(answer));
      expect(result.current.state).toEqual({
        kind: 'answered',
        photo: medal,
        answer,
      });
      expect(log).not.toHaveBeenCalled();
    });

    it('ignores the abandoned lookup failing', async () => {
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      const { result } = renderHook(() => useLookup());
      await start(result, coin);
      await start(result, medal);

      await act(async () => runs[0].reject(new Error('aborted')));

      expect(result.current.state).toEqual({
        kind: 'working',
        photo: medal,
        download: 'none',
      });
      expect(log).not.toHaveBeenCalled();
    });
  });

  describe('reset', () => {
    it('abandons the lookup and goes back to choosing', async () => {
      const { result } = renderHook(() => useLookup());
      await start(result, coin);

      act(() => result.current.reset());

      expect(runs[0].options.signal.aborted).toBe(true);
      expect(result.current.state).toEqual({ kind: 'choosing' });
    });

    it('ignores what the abandoned lookup reports later', async () => {
      const { result } = renderHook(() => useLookup());
      await start(result, coin);
      act(() => result.current.reset());

      act(() => runs[0].options.onProgress({ loaded: 5, total: 40 }));
      expect(result.current.state).toEqual({ kind: 'choosing' });

      await act(async () => runs[0].resolve(answer));
      expect(result.current.state).toEqual({ kind: 'choosing' });
      expect(markLookupModelReady).not.toHaveBeenCalled();
    });

    it('lets a photo be looked up afresh', async () => {
      const { result } = renderHook(() => useLookup());
      await start(result, coin);
      act(() => result.current.reset());

      await start(result, medal);
      await act(async () => runs[1].resolve(answer));

      expect(runs[1].options.signal.aborted).toBe(false);
      expect(result.current.state).toEqual({
        kind: 'answered',
        photo: medal,
        answer,
      });
    });
  });

  it('abandons the lookup when the dialog closes', async () => {
    const { result, unmount } = renderHook(() => useLookup());
    await start(result, coin);

    unmount();

    expect(runs[0].options.signal.aborted).toBe(true);
  });
});
