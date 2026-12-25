import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimilarEntry } from '../../data/fingerprints';
import { listEntryTags } from '../../data/tags';
import type { LookupResult } from '../Lookup/lookupResult';
import { suggestFromSimilar } from './suggestFromSimilar';

const findLookalikes = vi.hoisted(() => vi.fn<() => Promise<LookupResult>>());
vi.mock('../Lookup/load', () => ({
  loadLookupRuntime: async () => ({ findLookalikes }),
}));
const markLookupModelReady = vi.hoisted(() => vi.fn());
vi.mock('../Lookup/modelPreload', () => ({ markLookupModelReady }));
vi.mock('../../data/tags', () => ({ listEntryTags: vi.fn() }));

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });
const options = { signal: new AbortController().signal, onProgress: vi.fn() };

const entry = (
  id: string,
  place: string | null = null,
  categoryId = 'coins',
): SimilarEntry => ({
  item_id: id,
  title: id,
  place,
  category_id: categoryId,
  category_name: 'Coins',
  image_id: `image-${id}`,
  path_full: `u/${id}/a.webp`,
  path_thumb: null,
  distance: 0.1,
});

const finds = (result: LookupResult) =>
  findLookalikes.mockResolvedValue(result);

const suggest = () =>
  suggestFromSimilar({ photo, categoryId: 'coins' }, options);

const NOTHING = {
  title: null,
  other_titles: [],
  place: null,
  tags: [],
  text: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(listEntryTags).mockResolvedValue({
    data: [],
    error: null,
  } as never);
});

describe('suggestFromSimilar', () => {
  it('suggests what the similar entries share, nearest first whatever order their tags came in', async () => {
    finds({
      kind: 'strong',
      matches: [entry('one', 'Berlin'), entry('two', 'Berlin')],
    });
    vi.mocked(listEntryTags).mockResolvedValue({
      data: [
        { id: 'two', tags: ['silver', 'empire'] },
        { id: 'one', tags: ['empire', 'silver', 'proof'] },
      ],
      error: null,
    } as never);

    expect(await suggest()).toEqual({
      ...NOTHING,
      place: 'Berlin',
      tags: ['empire', 'silver'],
    });
    expect(findLookalikes).toHaveBeenCalledExactlyOnceWith(photo, options);
    expect(listEntryTags).toHaveBeenCalledExactlyOnceWith(['one', 'two']);
    expect(markLookupModelReady).toHaveBeenCalledOnce();
  });

  it('leaves the entry the photo belongs to out of the comparison', async () => {
    finds({ kind: 'nothing' });

    await suggestFromSimilar(
      { photo, categoryId: 'coins', entryId: 'own' },
      options,
    );

    expect(findLookalikes).toHaveBeenCalledExactlyOnceWith(photo, {
      ...options,
      exceptEntryId: 'own',
    });
  });

  it('leaves entries of other collections out', async () => {
    finds({
      kind: 'similar',
      matches: [entry('stamp', 'Bonn', 'stamps'), entry('coin', 'Berlin')],
    });

    expect(await suggest()).toEqual({ ...NOTHING, place: 'Berlin' });
    expect(listEntryTags).toHaveBeenCalledExactlyOnceWith(['coin']);
  });

  it('suggests nothing, and asks for no tags, where the collection has nothing similar', async () => {
    finds({ kind: 'nothing' });
    expect(await suggest()).toEqual(NOTHING);

    finds({ kind: 'similar', matches: [entry('stamp', 'Bonn', 'stamps')] });
    expect(await suggest()).toEqual(NOTHING);

    expect(listEntryTags).not.toHaveBeenCalled();
  });

  it('fails when the tags cannot be read', async () => {
    const error = new Error('offline');
    finds({ kind: 'similar', matches: [entry('coin')] });
    vi.mocked(listEntryTags).mockResolvedValue({ data: null, error } as never);

    await expect(suggest()).rejects.toBe(error);
  });
});
