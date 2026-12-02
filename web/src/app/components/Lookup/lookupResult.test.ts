import { describe, expect, it } from 'vitest';

import type { SimilarEntry } from '../../data/fingerprints';
import {
  lookupResultOf,
  SHOWN_MATCHES,
  SIMILAR_DISTANCE,
  STRONG_MATCH_DISTANCE,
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
    const many = Array.from({ length: SHOWN_MATCHES + 3 }, (_, index) =>
      entry(`entry-${index}`, 0.1),
    );

    const result = lookupResultOf(many);

    expect(result).toEqual({
      kind: 'strong',
      matches: many.slice(0, SHOWN_MATCHES),
    });
  });
});
