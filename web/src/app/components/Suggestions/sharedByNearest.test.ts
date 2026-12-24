import { describe, expect, it } from 'vitest';

import { sharedByNearest, type NearEntry } from './sharedByNearest';

const near = (tags: string[], place: string | null = null): NearEntry => ({
  tags,
  place,
});

describe('sharedByNearest', () => {
  it('suggests nothing without a similar entry', () => {
    expect(sharedByNearest([])).toEqual({
      title: null,
      other_titles: [],
      place: null,
      tags: [],
      text: null,
    });
  });

  it('takes over all a single similar entry has', () => {
    expect(sharedByNearest([near(['silver', 'empire'], 'Berlin')])).toEqual({
      title: null,
      other_titles: [],
      place: 'Berlin',
      tags: ['silver', 'empire'],
      text: null,
    });
  });

  it('leaves out what only one of two has', () => {
    const { place, tags } = sharedByNearest([
      near(['silver', 'empire'], 'Berlin'),
      near(['silver', 'gold'], 'Hamburg'),
    ]);

    expect(tags).toEqual(['silver']);
    expect(place).toBeNull();
  });

  it('puts what all three share before what two do, else in the order of the nearest', () => {
    const { place, tags } = sharedByNearest([
      near(['empire', 'proof', 'silver'], 'Hamburg'),
      near(['proof', 'silver', 'empire'], 'Berlin'),
      near(['silver'], 'Berlin'),
    ]);

    expect(tags).toEqual(['silver', 'empire', 'proof']);
    expect(place).toBe('Berlin');
  });

  it('asks no more than the three nearest', () => {
    const { tags } = sharedByNearest([
      near(['a']),
      near(['b']),
      near(['c']),
      near(['a', 'b', 'c']),
    ]);

    expect(tags).toEqual([]);
  });

  it('counts a tag once per entry, and an entry without a place for none', () => {
    const { place, tags } = sharedByNearest([
      near(['silver', 'silver'], ''),
      near([], ''),
    ]);

    expect(tags).toEqual([]);
    expect(place).toBeNull();
  });
});
