import { afterEach, describe, expect, it, vi } from 'vitest';

import type { UnindexedPhotograph } from '../../data/fingerprints';
import {
  BACKFILL_BATCH_SIZE,
  backfillSource,
  indexPhotographs,
  type BackfillProgress,
  type BackfillSteps,
} from './backfill';

const photographs = (count: number): UnindexedPhotograph[] =>
  Array.from({ length: count }, (_, index) => ({
    image_id: `image-${index}`,
    path_full: `u/i/${index}.webp`,
    path_thumb: `u/i/${index}.thumb.webp`,
  }));

function steps(overrides: Partial<BackfillSteps> = {}): BackfillSteps {
  return {
    download: vi.fn(async (path: string) => new Blob([path])),
    fingerprint: vi.fn(async (photo: Blob) => `[${await photo.text()}]`),
    store: vi.fn(async () => {}),
    ...overrides,
  };
}

function job(count: number, signal = new AbortController().signal) {
  return {
    photographs: photographs(count),
    model: 'dinov2-small-int8',
    signal,
    onProgress: vi.fn<(progress: BackfillProgress) => void>(),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('backfillSource', () => {
  it('reads the thumbnail where there is one, else the full size', () => {
    const [photograph] = photographs(1);

    expect(backfillSource(photograph)).toBe('u/i/0.thumb.webp');
    expect(backfillSource({ ...photograph, path_thumb: null })).toBe(
      'u/i/0.webp',
    );
  });
});

describe('indexPhotographs', () => {
  it('fingerprints every photograph and stores them a batch per request', async () => {
    const given = steps();
    const backfill = job(BACKFILL_BATCH_SIZE + 2);

    const result = await indexPhotographs(backfill, given);

    expect(result).toEqual({
      indexed: BACKFILL_BATCH_SIZE + 2,
      failed: 0,
      total: BACKFILL_BATCH_SIZE + 2,
    });
    const store = vi.mocked(given.store);
    expect(store).toHaveBeenCalledTimes(2);
    expect(store.mock.calls[0][0]).toHaveLength(BACKFILL_BATCH_SIZE);
    expect(store.mock.calls[1][0]).toHaveLength(2);
    expect(store.mock.calls[1][0]).toContainEqual({
      imageId: `image-${BACKFILL_BATCH_SIZE}`,
      model: 'dinov2-small-int8',
      embedding: `[u/i/${BACKFILL_BATCH_SIZE}.thumb.webp]`,
    });
    expect(
      backfill.onProgress.mock.calls.map(([progress]) => progress),
    ).toEqual([
      { indexed: 0, failed: 0, total: BACKFILL_BATCH_SIZE + 2 },
      {
        indexed: BACKFILL_BATCH_SIZE,
        failed: 0,
        total: BACKFILL_BATCH_SIZE + 2,
      },
      {
        indexed: BACKFILL_BATCH_SIZE + 2,
        failed: 0,
        total: BACKFILL_BATCH_SIZE + 2,
      },
    ]);
  });

  it('counts a photograph that will not download or fingerprint, and goes on with the rest', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const given = steps({
      download: vi.fn(async (path: string) => {
        if (path.startsWith('u/i/1.')) throw new Error('gone');
        return new Blob([path]);
      }),
    });

    const backfill = job(3);

    const result = await indexPhotographs(backfill, given);

    expect(result).toEqual({ indexed: 2, failed: 1, total: 3 });
    expect(backfill.onProgress).toHaveBeenNthCalledWith(2, {
      indexed: 0,
      failed: 1,
      total: 3,
    });
    expect(vi.mocked(given.store).mock.calls[0][0]).toHaveLength(2);
    expect(warn).toHaveBeenCalledWith(
      'A photograph could not be indexed',
      expect.any(Error),
    );
  });

  it('stores nothing for a batch none of whose photographs could be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const given = steps({
      fingerprint: vi.fn(async () => {
        throw new Error('undecodable');
      }),
    });

    expect(await indexPhotographs(job(2), given)).toEqual({
      indexed: 0,
      failed: 2,
      total: 2,
    });
    expect(given.store).not.toHaveBeenCalled();
  });

  it('ends at a refused store, which the caller reports', async () => {
    const refused = new Error('permission denied');
    const given = steps({
      store: vi.fn(async () => {
        throw refused;
      }),
    });

    await expect(
      indexPhotographs(job(BACKFILL_BATCH_SIZE + 1), given),
    ).rejects.toBe(refused);
    expect(given.store).toHaveBeenCalledOnce();
  });

  it('stops at a cancel, storing nothing more and counting no failure for it', async () => {
    const controller = new AbortController();
    const backfill = job(BACKFILL_BATCH_SIZE + 1, controller.signal);
    const given = steps({
      fingerprint: vi.fn(async () => {
        controller.abort(new Error('cancelled'));
        throw new Error('the worker was ended');
      }),
    });

    await expect(indexPhotographs(backfill, given)).rejects.toThrow(
      'cancelled',
    );
    expect(given.store).not.toHaveBeenCalled();
    expect(backfill.onProgress).toHaveBeenCalledOnce();
  });
});
