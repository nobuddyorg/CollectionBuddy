// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { DownloadProgress } from '../../lib/fingerprint';

const { preloadFingerprintModel, isFingerprintModelCached } = vi.hoisted(
  () => ({
    preloadFingerprintModel: vi.fn(),
    isFingerprintModelCached: vi.fn(),
  }),
);
vi.mock('./load', () => ({
  loadLookupRuntime: async () => ({
    preloadFingerprintModel,
    isFingerprintModelCached,
  }),
}));

// Module state: each test loads a fresh copy, as a fresh page would.
async function freshPreload() {
  vi.resetModules();
  return import('./modelPreload');
}

beforeEach(() => {
  preloadFingerprintModel.mockReset();
  isFingerprintModelCached.mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('lookup model preload', () => {
  it('is idle until someone asks for it', async () => {
    const { useLookupModelState } = await freshPreload();

    const { result } = renderHook(() => useLookupModelState());

    expect(result.current).toEqual({ status: 'idle' });
    expect(preloadFingerprintModel).not.toHaveBeenCalled();
  });

  it('reports download progress, then ready', async () => {
    let report: (progress: DownloadProgress) => void = () => {};
    let finish: () => void = () => {};
    preloadFingerprintModel.mockImplementation(
      ({ onProgress }: { onProgress: typeof report }) => {
        report = onProgress;
        return new Promise<void>((resolve) => {
          finish = resolve;
        });
      },
    );
    const { preloadLookupModel, useLookupModelState } = await freshPreload();
    const { result } = renderHook(() => useLookupModelState());

    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = preloadLookupModel();
    });
    expect(result.current).toEqual({
      status: 'downloading',
      loaded: 0,
      total: 0,
    });
    await vi.waitFor(() => expect(preloadFingerprintModel).toHaveBeenCalled());

    act(() => report({ loaded: 30, total: 90 }));
    expect(result.current).toEqual({
      status: 'downloading',
      loaded: 30,
      total: 90,
    });

    await act(async () => {
      finish();
      await done;
    });
    expect(result.current).toEqual({ status: 'ready' });
  });

  it('starts one download however often it is asked', async () => {
    preloadFingerprintModel.mockResolvedValue(undefined);
    const { preloadLookupModel } = await freshPreload();

    await Promise.all([preloadLookupModel(), preloadLookupModel()]);
    await preloadLookupModel();

    expect(preloadFingerprintModel).toHaveBeenCalledOnce();
  });

  it('reports a failed download, logs it, and lets it be tried again', async () => {
    const error = new Error('HTTP 404');
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    preloadFingerprintModel
      .mockRejectedValueOnce(error)
      .mockResolvedValueOnce(undefined);
    const { preloadLookupModel, useLookupModelState } = await freshPreload();
    const { result } = renderHook(() => useLookupModelState());

    await act(() => preloadLookupModel());
    expect(result.current).toEqual({ status: 'failed' });
    expect(log).toHaveBeenCalledWith(
      'Fingerprint model download failed',
      error,
    );

    await act(() => preloadLookupModel());
    expect(result.current).toEqual({ status: 'ready' });
  });

  it('stops listening once its reader unmounts', async () => {
    const { useLookupModelState } = await freshPreload();
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useLookupModelState());

    unmount();

    expect(remove).toHaveBeenCalledWith(
      'collectionbuddy:fingerprint-model',
      expect.any(Function),
    );
  });

  it('renders idle on the server', async () => {
    const { useLookupModelState } = await freshPreload();
    function Probe() {
      return <span>{useLookupModelState().status}</span>;
    }

    expect(renderToString(<Probe />)).toContain('idle');
  });

  describe('a lookup or backfill that downloaded the model', () => {
    it('turns the menu ready without a download of its own', async () => {
      const { markLookupModelReady, useLookupModelState } =
        await freshPreload();
      const { result } = renderHook(() => useLookupModelState());

      act(() => markLookupModelReady());

      expect(result.current).toEqual({ status: 'ready' });
      expect(preloadFingerprintModel).not.toHaveBeenCalled();
    });

    it('tells no reader again once the model is ready', async () => {
      const { markLookupModelReady, useLookupModelState } =
        await freshPreload();
      let renders = 0;
      renderHook(() => {
        renders += 1;
        return useLookupModelState();
      });
      act(() => markLookupModelReady());
      const rendersWhenReady = renders;

      act(() => markLookupModelReady());

      expect(renders).toBe(rendersWhenReady);
    });

    it('keeps a download from starting once the model is ready', async () => {
      const { markLookupModelReady, preloadLookupModel } = await freshPreload();
      markLookupModelReady();

      await preloadLookupModel();

      expect(preloadFingerprintModel).not.toHaveBeenCalled();
    });
  });

  describe('a model cached before this page loaded', () => {
    it('reads as ready without downloading it again', async () => {
      isFingerprintModelCached.mockResolvedValue(true);
      const { detectCachedLookupModel, useLookupModelState } =
        await freshPreload();
      const { result } = renderHook(() => useLookupModelState());

      await act(() => detectCachedLookupModel());

      expect(result.current).toEqual({ status: 'ready' });
      expect(preloadFingerprintModel).not.toHaveBeenCalled();
    });

    it('leaves the download to be offered when nothing is cached', async () => {
      isFingerprintModelCached.mockResolvedValue(false);
      const { detectCachedLookupModel, useLookupModelState } =
        await freshPreload();
      const { result } = renderHook(() => useLookupModelState());

      await act(() => detectCachedLookupModel());

      expect(result.current).toEqual({ status: 'idle' });
    });

    it('turns a failed download ready once a lookup has cached the model', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {});
      preloadFingerprintModel.mockRejectedValue(new Error('offline'));
      isFingerprintModelCached.mockResolvedValue(true);
      const {
        detectCachedLookupModel,
        preloadLookupModel,
        useLookupModelState,
      } = await freshPreload();
      const { result } = renderHook(() => useLookupModelState());
      await act(() => preloadLookupModel());

      await act(() => detectCachedLookupModel());

      expect(result.current).toEqual({ status: 'ready' });
    });

    it('does not look while a download runs, nor once the model is ready', async () => {
      let finish: () => void = () => {};
      preloadFingerprintModel.mockReturnValue(
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
      );
      const { detectCachedLookupModel, preloadLookupModel } =
        await freshPreload();
      const done = preloadLookupModel();

      await detectCachedLookupModel();
      await vi.waitFor(() =>
        expect(preloadFingerprintModel).toHaveBeenCalled(),
      );
      finish();
      await done;
      await detectCachedLookupModel();

      expect(isFingerprintModelCached).not.toHaveBeenCalled();
    });

    it('logs a check that fails and keeps offering the download', async () => {
      const error = new Error('chunk failed to load');
      const log = vi.spyOn(console, 'error').mockImplementation(() => {});
      isFingerprintModelCached.mockRejectedValue(error);
      const { detectCachedLookupModel, useLookupModelState } =
        await freshPreload();
      const { result } = renderHook(() => useLookupModelState());

      await act(() => detectCachedLookupModel());

      expect(result.current).toEqual({ status: 'idle' });
      expect(log).toHaveBeenCalledWith(
        'Could not check for a cached fingerprint model',
        error,
      );
    });
  });
});
