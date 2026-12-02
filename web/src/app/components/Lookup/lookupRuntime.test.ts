import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  findSimilarEntries,
  insertFingerprints,
  listUnindexedPhotographs,
  type SimilarEntry,
  type UnindexedPhotograph,
} from '../../data/fingerprints';
import { createSignedUrls, downloadImageObject } from '../../data/images';
import {
  fingerprintPhoto,
  isFingerprintModelCached,
  openFingerprinter,
  preloadFingerprintModel,
} from '../../lib/fingerprint';
import * as runtime from './lookupRuntime';
import {
  indexAll,
  indexNewPhotograph,
  listUnindexed,
  lookUp,
} from './lookupRuntime';

vi.mock('../../lib/fingerprint', () => ({
  FINGERPRINT_MODEL: 'test-model',
  fingerprintPhoto: vi.fn(),
  openFingerprinter: vi.fn(),
  preloadFingerprintModel: vi.fn(),
  isFingerprintModelCached: vi.fn(),
}));
vi.mock('../../data/fingerprints', () => ({
  findSimilarEntries: vi.fn(),
  insertFingerprints: vi.fn(),
  listUnindexedPhotographs: vi.fn(),
}));
vi.mock('../../data/images', () => ({
  createSignedUrls: vi.fn(),
  downloadImageObject: vi.fn(),
}));

const photo = new Blob(['jpeg'], { type: 'image/jpeg' });
const fingerprint = new Float32Array([0.5, 0.25]);

const entry = (
  n: number,
  distance: number,
  pathThumb: string | null = `u/${n}/thumb.webp`,
): SimilarEntry => ({
  item_id: `item-${n}`,
  title: `Entry ${n}`,
  place: null,
  category_id: 'cat-1',
  category_name: 'Coins',
  image_id: `image-${n}`,
  path_full: `u/${n}/full.webp`,
  path_thumb: pathThumb,
  distance,
});

const signed = (
  path: string | null,
  signedUrl: string,
  error: string | null = null,
) => ({
  path,
  signedUrl,
  error,
});

const photograph = (
  n: number,
  pathThumb: string | null = `u/${n}/thumb.webp`,
): UnindexedPhotograph => ({
  image_id: `image-${n}`,
  path_full: `u/${n}/full.webp`,
  path_thumb: pathThumb,
});

beforeEach(() => {
  vi.mocked(fingerprintPhoto).mockResolvedValue(fingerprint);
  vi.mocked(insertFingerprints).mockResolvedValue({ error: null } as never);
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('the lookup chunk', () => {
  it('carries the model preload and cache check with it', () => {
    expect(runtime.preloadFingerprintModel).toBe(preloadFingerprintModel);
    expect(runtime.isFingerprintModelCached).toBe(isFingerprintModelCached);
  });
});

describe('indexNewPhotograph', () => {
  it("stores the photograph's fingerprint under the current model, as pgvector text", async () => {
    await indexNewPhotograph('image-1', photo);

    expect(fingerprintPhoto).toHaveBeenCalledWith(photo);
    expect(insertFingerprints).toHaveBeenCalledWith([
      { imageId: 'image-1', model: 'test-model', embedding: '[0.5,0.25]' },
    ]);
  });

  it('throws when the fingerprint is not stored, so the caller can log it', async () => {
    const failure = new Error('insert failed');
    vi.mocked(insertFingerprints).mockResolvedValue({
      error: failure,
    } as never);

    await expect(indexNewPhotograph('image-1', photo)).rejects.toBe(failure);
  });
});

describe('lookUp', () => {
  function answerSimilar(entries: SimilarEntry[]) {
    vi.mocked(findSimilarEntries).mockResolvedValue({
      data: entries,
      error: null,
    } as never);
  }

  function answerSigned(rows: ReturnType<typeof signed>[]) {
    vi.mocked(createSignedUrls).mockResolvedValue({
      data: rows,
      error: null,
    } as never);
  }

  it('compares the fingerprint, never the photo, against a dozen candidates of the current model', async () => {
    answerSimilar([]);

    await lookUp(photo, {});

    expect(findSimilarEntries).toHaveBeenCalledWith({
      embedding: '[0.5,0.25]',
      model: 'test-model',
      count: 12,
    });
  });

  it('reports model download progress and honours cancelling while fingerprinting', async () => {
    answerSimilar([]);
    const options = {
      onProgress: vi.fn(),
      signal: new AbortController().signal,
    };

    await lookUp(photo, options);

    expect(fingerprintPhoto).toHaveBeenCalledWith(photo, options);
  });

  it('answers with the close entries and a signed thumbnail for each, or the full size where there is none', async () => {
    answerSimilar([entry(1, 0.1), entry(2, 0.3, null), entry(3, 0.5)]);
    answerSigned([
      signed('u/1/thumb.webp', 'https://signed/1'),
      signed('u/2/full.webp', 'https://signed/2'),
    ]);

    const answer = await lookUp(photo, {});

    expect(answer).toEqual({
      result: { kind: 'strong', matches: [entry(1, 0.1), entry(2, 0.3, null)] },
      photoUrls: {
        'u/1/thumb.webp': 'https://signed/1',
        'u/2/full.webp': 'https://signed/2',
      },
    });
    expect(createSignedUrls).toHaveBeenCalledWith([
      'u/1/thumb.webp',
      'u/2/full.webp',
    ]);
  });

  it('leaves out a photo that would not sign, so its card shows none', async () => {
    answerSimilar([
      entry(1, 0.25),
      entry(2, 0.26),
      entry(3, 0.27),
      entry(4, 0.28),
    ]);
    answerSigned([
      signed('u/1/thumb.webp', 'https://signed/1'),
      signed(null, 'https://signed/2'),
      signed('u/3/thumb.webp', ''),
      signed('u/4/thumb.webp', 'https://signed/4', 'Object not found'),
    ]);

    const { result, photoUrls } = await lookUp(photo, {});

    expect(result.kind).toBe('similar');
    expect(photoUrls).toEqual({ 'u/1/thumb.webp': 'https://signed/1' });
  });

  it('signs nothing when no entry is close enough', async () => {
    answerSimilar([entry(1, 0.5)]);

    expect(await lookUp(photo, {})).toEqual({
      result: { kind: 'nothing' },
      photoUrls: {},
    });
    expect(createSignedUrls).not.toHaveBeenCalled();
  });

  it('asks the database nothing once cancelled during fingerprinting', async () => {
    const controller = new AbortController();
    const reason = new Error('closed');
    vi.mocked(fingerprintPhoto).mockImplementation(async () => {
      controller.abort(reason);
      return fingerprint;
    });

    await expect(lookUp(photo, { signal: controller.signal })).rejects.toBe(
      reason,
    );
    expect(findSimilarEntries).not.toHaveBeenCalled();
  });

  it('throws when the comparison fails, signing nothing', async () => {
    const failure = new Error('rpc failed');
    vi.mocked(findSimilarEntries).mockResolvedValue({
      data: null,
      error: failure,
    } as never);

    await expect(lookUp(photo, {})).rejects.toBe(failure);
    expect(createSignedUrls).not.toHaveBeenCalled();
  });

  it('throws when the photos cannot be signed at all', async () => {
    const failure = new Error('sign failed');
    answerSimilar([entry(1, 0.1)]);
    vi.mocked(createSignedUrls).mockResolvedValue({
      data: null,
      error: failure,
    } as never);

    await expect(lookUp(photo, {})).rejects.toBe(failure);
  });
});

describe('listUnindexed', () => {
  it('lists the photographs with no fingerprint of the current model', async () => {
    vi.mocked(listUnindexedPhotographs).mockResolvedValue({
      data: [photograph(1)],
      error: null,
    });

    expect(await listUnindexed()).toEqual([photograph(1)]);
    expect(listUnindexedPhotographs).toHaveBeenCalledWith('test-model');
  });

  it('throws when the list cannot be read', async () => {
    const failure = new Error('list failed');
    vi.mocked(listUnindexedPhotographs).mockResolvedValue({
      data: null,
      error: failure,
    });

    await expect(listUnindexed()).rejects.toMatchObject({
      message: 'The unindexed photographs could not be listed',
      cause: failure,
    });
  });
});

describe('indexAll', () => {
  function openFake() {
    const fingerprinter = {
      fingerprint: vi.fn(async (blob: Blob) =>
        (await blob.text()).endsWith('1/thumb.webp')
          ? new Float32Array([1, 0])
          : new Float32Array([0, 1]),
      ),
      preload: vi.fn(),
      close: vi.fn(),
    };
    vi.mocked(openFingerprinter).mockReturnValue(fingerprinter);
    return fingerprinter;
  }

  function answerDownloads(failures: Record<string, unknown> = {}) {
    vi.mocked(downloadImageObject).mockImplementation(
      (path: string) =>
        Promise.resolve(
          path in failures
            ? { data: null, error: failures[path] }
            : { data: new Blob([path]), error: null },
        ) as never,
    );
  }

  const options = (signal = new AbortController().signal) => ({
    signal,
    onProgress: vi.fn(),
    onModelProgress: vi.fn(),
  });

  it('fingerprints every photograph in one worker and stores them under the current model', async () => {
    const fingerprinter = openFake();
    answerDownloads();
    const job = options();

    const progress = await indexAll([photograph(1), photograph(2, null)], job);

    expect(progress).toEqual({ indexed: 2, failed: 0, total: 2 });
    expect(openFingerprinter).toHaveBeenCalledTimes(1);
    expect(openFingerprinter).toHaveBeenCalledWith({
      onProgress: job.onModelProgress,
      signal: job.signal,
    });
    expect(downloadImageObject).toHaveBeenCalledWith('u/1/thumb.webp');
    expect(downloadImageObject).toHaveBeenCalledWith('u/2/full.webp');
    expect(vi.mocked(insertFingerprints).mock.calls[0][0]).toEqual(
      expect.arrayContaining([
        { imageId: 'image-1', model: 'test-model', embedding: '[1,0]' },
        { imageId: 'image-2', model: 'test-model', embedding: '[0,1]' },
      ]),
    );
    expect(job.onProgress).toHaveBeenLastCalledWith(progress);
    expect(fingerprinter.close).toHaveBeenCalledTimes(1);
  });

  it('counts and skips a photograph that will not download, logging why', async () => {
    openFake();
    const failure = new Error('download failed');
    answerDownloads({ 'u/2/thumb.webp': failure });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const progress = await indexAll([photograph(1), photograph(2)], options());

    expect(progress).toEqual({ indexed: 1, failed: 1, total: 2 });
    expect(warn).toHaveBeenCalledWith(expect.any(String), failure);
    expect(insertFingerprints).toHaveBeenCalledWith([
      { imageId: 'image-1', model: 'test-model', embedding: '[1,0]' },
    ]);
  });

  it('ends on a failed store and still closes the worker', async () => {
    const fingerprinter = openFake();
    answerDownloads();
    const failure = new Error('insert failed');
    vi.mocked(insertFingerprints).mockResolvedValue({
      error: failure,
    } as never);

    await expect(indexAll([photograph(1)], options())).rejects.toBe(failure);
    expect(fingerprinter.close).toHaveBeenCalledTimes(1);
  });

  it('closes the worker when cancelled', async () => {
    const fingerprinter = openFake();
    const controller = new AbortController();
    controller.abort(new Error('cancelled'));

    await expect(
      indexAll([photograph(1)], options(controller.signal)),
    ).rejects.toThrow('cancelled');
    expect(downloadImageObject).not.toHaveBeenCalled();
    expect(fingerprinter.close).toHaveBeenCalledTimes(1);
  });
});
