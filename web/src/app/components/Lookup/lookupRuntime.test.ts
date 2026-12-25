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
  openFingerprinter,
  preloadFingerprintModel,
} from '../../lib/fingerprint';
import * as runtime from './lookupRuntime';
import {
  findLookalikes,
  indexAll,
  indexNewPhotograph,
  listUnindexed,
  lookUp,
} from './lookupRuntime';

vi.mock('../../lib/fingerprint', () => ({
  FINGERPRINT_MODEL: 'test-model',
  openFingerprinter: vi.fn(),
  preloadFingerprintModel: vi.fn(),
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

/** A fingerprinter that answers every look at a photo alike. */
function openFake() {
  const fingerprinter = {
    fingerprint: vi.fn<ReturnType<typeof openFingerprinter>['fingerprint']>(
      async () => fingerprint,
    ),
    preload: vi.fn(),
    close: vi.fn(),
  };
  vi.mocked(openFingerprinter).mockReturnValueOnce(fingerprinter);
  return fingerprinter;
}

beforeEach(() => {
  vi.mocked(insertFingerprints).mockResolvedValue({ error: null } as never);
});

afterEach(() => {
  vi.resetAllMocks();
  vi.restoreAllMocks();
});

describe('the lookup chunk', () => {
  it('carries the model preload with it', () => {
    expect(runtime.preloadFingerprintModel).toBe(preloadFingerprintModel);
  });
});

describe('indexNewPhotograph', () => {
  /** A fingerprint the test settles by hand, to hold one photograph while others arrive. */
  function hold(fingerprinter: ReturnType<typeof openFake>) {
    let resolve!: (value: Float32Array) => void;
    let reject!: (reason: unknown) => void;
    fingerprinter.fingerprint.mockReturnValueOnce(
      new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      }),
    );
    return { answer: () => resolve(fingerprint), fail: reject };
  }

  it("stores the photograph's fingerprint under the current model, as pgvector text", async () => {
    const fingerprinter = openFake();

    await indexNewPhotograph('image-1', photo);

    // The stored look: any other view would make it incomparable with the rest.
    expect(fingerprinter.fingerprint).toHaveBeenCalledExactlyOnceWith(photo);
    expect(insertFingerprints).toHaveBeenCalledWith([
      { imageId: 'image-1', model: 'test-model', embedding: '[0.5,0.25]' },
    ]);
  });

  it('throws when the fingerprint is not stored, so the caller can log it', async () => {
    openFake();
    const failure = new Error('insert failed');
    vi.mocked(insertFingerprints).mockResolvedValue({
      error: failure,
    } as never);

    await expect(indexNewPhotograph('image-1', photo)).rejects.toBe(failure);
  });

  it('shares one open model between photographs added together, closed after the last and before it is stored', async () => {
    const fingerprinter = openFake();
    const first = hold(fingerprinter);
    const second = hold(fingerprinter);
    const firstIndexed = indexNewPhotograph('image-1', photo);
    const secondIndexed = indexNewPhotograph('image-2', photo);

    first.answer();
    await firstIndexed;
    expect(fingerprinter.close).not.toHaveBeenCalled();

    vi.mocked(insertFingerprints).mockReturnValueOnce(
      new Promise(() => {}) as never,
    );
    second.answer();
    void secondIndexed;
    await vi.waitFor(() => expect(fingerprinter.close).toHaveBeenCalledOnce());
    expect(openFingerprinter).toHaveBeenCalledOnce();
  });

  it('opens the model again for a photograph added later', async () => {
    openFake();
    const later = openFake();

    await indexNewPhotograph('image-1', photo);
    await indexNewPhotograph('image-2', photo);

    expect(later.fingerprint).toHaveBeenCalledOnce();
    expect(later.close).toHaveBeenCalledOnce();
  });

  it('opens another worker after a failure, and closes the failed one once its last photograph has settled', async () => {
    const broken = openFake();
    const working = openFake();
    const first = hold(broken);
    const second = hold(broken);
    const firstIndexed = indexNewPhotograph('image-1', photo);
    const secondIndexed = indexNewPhotograph('image-2', photo);
    const failure = new Error('worker crashed');

    first.fail(failure);
    await expect(firstIndexed).rejects.toBe(failure);
    expect(broken.close).not.toHaveBeenCalled();

    const third = hold(working);
    const thirdIndexed = indexNewPhotograph('image-3', photo);
    second.fail(failure);
    await expect(secondIndexed).rejects.toBe(failure);
    expect(broken.close).toHaveBeenCalledOnce();

    // The failed worker's end leaves the newer one shared.
    const fourthIndexed = indexNewPhotograph('image-4', photo);
    third.answer();
    await Promise.all([thirdIndexed, fourthIndexed]);
    expect(openFingerprinter).toHaveBeenCalledTimes(2);
    expect(working.close).toHaveBeenCalledOnce();
  });
});

describe('lookUp', () => {
  let fingerprinter: ReturnType<typeof openFake>;
  beforeEach(() => {
    fingerprinter = openFake();
  });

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

    expect(openFingerprinter).toHaveBeenCalledExactlyOnceWith(options);
  });

  /** Answers each look in turn with what it finds. */
  function answerLooks(...looks: SimilarEntry[][]) {
    for (const entries of looks) {
      vi.mocked(findSimilarEntries).mockResolvedValueOnce({
        data: entries,
        error: null,
      } as never);
    }
  }
  const looksTaken = () =>
    fingerprinter.fingerprint.mock.calls.map(([, view]) => view);

  it('looks once, the way photos are indexed, when that finds a strong match', async () => {
    answerLooks([entry(1, 0.1)]);
    answerSigned([]);

    await lookUp(photo, {});

    expect(looksTaken()).toEqual([{}]);
    expect(fingerprinter.close).toHaveBeenCalledOnce();
  });

  it('looks closer and then at the photo turned, one look at a time, until one finds a strong match', async () => {
    answerLooks(
      [entry(1, 0.3), entry(2, 0.4)],
      [entry(2, 0.38)],
      [entry(2, 0.15), entry(1, 0.5)],
    );
    answerSigned([]);

    const { result } = await lookUp(photo, {});

    expect(looksTaken()).toEqual([{}, { cropShare: 0.6 }, { quarterTurns: 2 }]);
    expect(result).toEqual({
      kind: 'strong',
      matches: [entry(2, 0.15), entry(1, 0.3)],
    });
    expect(createSignedUrls).toHaveBeenCalledOnce();
  });

  it('takes every look before answering anything less, from the nearest over all of them', async () => {
    answerLooks(
      [entry(1, 0.5)],
      [entry(1, 0.34)],
      [entry(2, 0.6)],
      [entry(2, 0.3)],
      [entry(1, 0.4)],
    );
    answerSigned([]);

    const { result } = await lookUp(photo, {});

    expect(looksTaken()).toEqual([
      {},
      { cropShare: 0.6 },
      { quarterTurns: 2 },
      { quarterTurns: 1 },
      { quarterTurns: 3 },
    ]);
    expect(result).toEqual({
      kind: 'similar',
      matches: [entry(2, 0.3), entry(1, 0.34)],
    });
  });

  it('leaves the entry the photo belongs to out, which ends no search as a strong match', async () => {
    answerLooks(
      [entry(1, 0), entry(2, 0.4), entry(3, 0.5)],
      [entry(1, 0.1), entry(3, 0.15)],
    );

    const result = await runtime.findLookalikes(photo, {
      exceptEntryId: entry(1, 0).item_id,
    });

    expect(looksTaken()).toEqual([{}, { cropShare: 0.6 }]);
    expect(result).toEqual({ kind: 'strong', matches: [entry(3, 0.15)] });
  });

  it('looks no further where nothing is indexed to compare with', async () => {
    answerSimilar([]);

    expect((await lookUp(photo, {})).result).toEqual({ kind: 'nothing' });
    expect(looksTaken()).toEqual([{}]);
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

  it('finds the close entries without signing a photo where none is shown', async () => {
    answerSimilar([entry(1, 0.1), entry(3, 0.5)]);

    expect(await findLookalikes(photo, {})).toEqual({
      kind: 'strong',
      matches: [entry(1, 0.1)],
    });
    expect(createSignedUrls).not.toHaveBeenCalled();
  });

  it('asks the database nothing once cancelled during fingerprinting', async () => {
    const controller = new AbortController();
    const reason = new Error('closed');
    fingerprinter.fingerprint.mockImplementation(async () => {
      controller.abort(reason);
      return fingerprint;
    });

    await expect(lookUp(photo, { signal: controller.signal })).rejects.toBe(
      reason,
    );
    expect(findSimilarEntries).not.toHaveBeenCalled();
    expect(fingerprinter.close).toHaveBeenCalledOnce();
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
  function openReading() {
    const fingerprinter = openFake();
    fingerprinter.fingerprint.mockImplementation(async (blob) =>
      (await blob.text()).endsWith('1/thumb.webp')
        ? new Float32Array([1, 0])
        : new Float32Array([0, 1]),
    );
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
    const fingerprinter = openReading();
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
    openReading();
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
    const fingerprinter = openReading();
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
