import { describe, expect, it } from 'vitest';

import type { SimilarEntry } from '../../data/fingerprints';
import {
  lookupResultOf,
  mergeNearest,
  SHOWN_MATCHES,
  SIMILAR_DISTANCE,
  STRONG_MATCH_DISTANCE,
  STRONG_MATCH_LEAD,
} from './lookupResult';

const entry = (id: string, distance: number): SimilarEntry => ({
  item_id: id,
  title: id,
  place: null,
  category_id: 'category',
  category_name: 'Münzen',
  image_id: `image-${id}`,
  path_full: `u/${id}/a.webp`,
  path_thumb: null,
  distance,
});

describe('lookupResultOf', () => {
  it('says nothing like it is there when no entry comes within the similar distance', () => {
    expect(lookupResultOf([])).toEqual({ kind: 'nothing' });
    expect(lookupResultOf([entry('far', SIMILAR_DISTANCE)])).toEqual({
      kind: 'nothing',
    });
  });

  it('calls a nearest entry under the strong distance a strong match, and keeps the similar ones after it', () => {
    const strong = entry('same', STRONG_MATCH_DISTANCE - 0.01);
    const similar = entry('close', SIMILAR_DISTANCE - 0.01);

    expect(
      lookupResultOf([strong, similar, entry('far', SIMILAR_DISTANCE + 0.1)]),
    ).toEqual({ kind: 'strong', matches: [strong, similar] });
  });

  it('calls a nearest entry at the strong distance or beyond only similar', () => {
    const similar = entry('close', STRONG_MATCH_DISTANCE);

    expect(lookupResultOf([similar])).toEqual({
      kind: 'similar',
      matches: [similar],
    });
  });

  it('shows no more than a handful of cards', () => {
    const many = [
      entry('same', 0.1),
      ...Array.from({ length: SHOWN_MATCHES + 2 }, (_, index) =>
        entry(`entry-${index}`, 0.3),
      ),
    ];

    expect(lookupResultOf(many)).toEqual({
      kind: 'strong',
      matches: many.slice(0, SHOWN_MATCHES),
    });
  });

  // Every coin lies near every other, so nearness alone says nothing in a coin collection.
  it('calls a nearest entry only similar in a crowd just as near, in the same order', () => {
    const third = 0.15;
    const crowd = [
      entry('nearest', STRONG_MATCH_LEAD * third),
      entry('second', 0.13),
      entry('third', third),
    ];

    expect(lookupResultOf(crowd)).toEqual({ kind: 'similar', matches: crowd });
    expect(
      lookupResultOf([
        entry('nearest', STRONG_MATCH_LEAD * third - 0.001),
        ...crowd.slice(1),
      ]).kind,
    ).toBe('strong');
  });

  it('measures the lead against a third entry too far off to show', () => {
    const nearest = entry('same', 0.19);

    expect(
      lookupResultOf([nearest, entry('far', 0.5), entry('farther', 0.6)]),
    ).toEqual({ kind: 'strong', matches: [nearest] });
  });

  it('calls an item entered twice a strong match', () => {
    const twice = [entry('once', 0.1), entry('again', 0.1)];

    expect(lookupResultOf(twice).kind).toBe('strong');
    expect(lookupResultOf([...twice, entry('other', 0.3)]).kind).toBe('strong');
  });
});

describe('mergeNearest', () => {
  it('keeps each entry once, at its smaller distance, nearest first', () => {
    const upright = [entry('a', 0.2), entry('b', 0.3), entry('c', 0.5)];
    const turned = [entry('b', 0.1), entry('d', 0.25), entry('a', 0.4)];

    const expected = [
      entry('b', 0.1),
      entry('a', 0.2),
      entry('d', 0.25),
      entry('c', 0.5),
    ];
    expect(mergeNearest(upright, turned)).toEqual(expected);
    expect(mergeNearest(turned, upright)).toEqual(expected);
  });
});
