import { describe, expect, it } from 'vitest';

import { MAX_TAGS } from '../../lib/textLimits';
import { matchingTags, storedSpelling, withTypedTag } from './tagMatches';

const match = (typed: string, known: string[], taken: string[] = []) =>
  matchingTags({ typed, known, taken });

describe('matchingTags', () => {
  it('offers nothing before anything is typed', () => {
    expect(match('', ['silver'])).toEqual([]);
    expect(match('   ', ['silver'])).toEqual([]);
  });

  it('offers only the tags containing what was typed', () => {
    expect(match('sil', ['gold', 'silver', 'bronze'])).toEqual(['silver']);
  });

  it('puts the start of a word before the middle of one, each most used first', () => {
    expect(
      match('mark', [
        'Reichsmark',
        'German mark',
        'Denmark',
        'Marked',
        'half-mark',
      ]),
    ).toEqual(['German mark', 'Marked', 'half-mark', 'Reichsmark', 'Denmark']);
  });

  it('takes several words typed as one text', () => {
    expect(match('man co', ['Ottoman coin', 'Roman coin', 'coin'])).toEqual([
      'Ottoman coin',
      'Roman coin',
    ]);
  });

  it('counts a digit as part of a word', () => {
    expect(match('9', ['1990', 'year 9'])).toEqual(['year 9', '1990']);
  });

  it('finds a later word starting with what an earlier one only contains', () => {
    expect(match('mark', ['Denmark', 'Denmark marks'])).toEqual([
      'Denmark marks',
      'Denmark',
    ]);
  });

  it('ignores case and accents on both sides, and keeps the stored spelling', () => {
    expect(match('MUNZE', ['Münze'])).toEqual(['Münze']);
    expect(match('münze', ['Munze'])).toEqual(['Munze']);
    expect(match('ho', ['Phở'])).toEqual(['Phở']);
  });

  it('finds ß typed as ss, and the other way round', () => {
    expect(match('strasse', ['Straßenbahn'])).toEqual(['Straßenbahn']);
    expect(match('straße', ['Strassenbahn'])).toEqual(['Strassenbahn']);
  });

  it('ignores the spaces around what was typed', () => {
    expect(match('  silver ', ['silver'])).toEqual(['silver']);
  });

  it('leaves out the tags already on the entry, in any case', () => {
    expect(
      match('sil', ['silver', 'Silver', 'silk'], ['SILVER', 'gold']),
    ).toEqual(['silk']);
  });

  // Two different tags, and the database keeps them apart.
  it('still offers a tag that differs from one on the entry by an accent', () => {
    expect(match('mun', ['Münze'], ['Munze'])).toEqual(['Münze']);
  });

  it('offers eight at most, the start of a word winning the last place', () => {
    const inside = Array.from({ length: 9 }, (_, index) => `xsilver${index}`);
    expect(match('silver', [...inside, 'silver'])).toEqual([
      'silver',
      ...inside.slice(0, 7),
    ]);
  });
});

describe('storedSpelling', () => {
  it('takes the collection’s spelling when only the case differs', () => {
    expect(storedSpelling('SILVER', ['gold', 'Silver'])).toBe('Silver');
  });

  it('takes the most used of several spellings', () => {
    expect(storedSpelling('SILVER', ['Silver', 'silver'])).toBe('Silver');
  });

  it('keeps a spelling the collection has, even beside a more used one', () => {
    expect(storedSpelling('silver', ['Silver', 'silver'])).toBe('silver');
  });

  it('keeps a tag the collection does not have, accents included', () => {
    expect(storedSpelling('Munze', ['Münze'])).toBe('Munze');
  });
});

describe('withTypedTag', () => {
  it('adds the tag after the ones there', () => {
    expect(withTypedTag(['gold'], 'silver')).toEqual(['gold', 'silver']);
  });

  it.each([
    ['nothing is typed', ['gold'], ''],
    ['it is there already', ['gold', 'silver'], 'silver'],
    [
      'the entry has as many as it may',
      Array.from({ length: MAX_TAGS }, (_, index) => `tag${index}`),
      'silver',
    ],
  ])('hands back the very same tags where %s', (_, tags, typed) => {
    expect(withTypedTag(tags, typed)).toBe(tags);
  });

  it('fills the last free place', () => {
    const tags = Array.from({ length: MAX_TAGS - 1 }, (_, n) => `tag${n}`);
    expect(withTypedTag(tags, 'silver')).toHaveLength(MAX_TAGS);
  });
});
