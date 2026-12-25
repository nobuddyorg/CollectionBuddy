import { describe, expect, it } from 'vitest';

import {
  NOTHING_REPLACED,
  withReplaced,
  type ReplacedValues,
} from './replacedValues';

/** Runs taps on one field, each from what it had to what it then has. */
const afterTaps = (
  field: keyof ReplacedValues,
  taps: [from: string, to: string][],
) => {
  const formWith = (value: string) => ({
    title: '',
    place: '',
    [field]: value,
  });
  return taps.reduce(
    (replaced, [from, to]) =>
      withReplaced(replaced, { form: formWith(from), filled: formWith(to) }),
    NOTHING_REPLACED,
  )[field];
};

describe.each(['title', 'place'] as const)('withReplaced for a %s', (field) => {
  it.each<{
    taps: [from: string, to: string][];
    after: string;
    before: string;
  }>([
    { after: 'a tap', taps: [['Coin', 'Eagle']], before: 'Coin' },
    { after: 'a tap that filled it', taps: [['', 'Eagle']], before: '' },
    { after: 'a tap over blanks', taps: [[' ', 'Eagle']], before: '' },
    {
      after: 'one suggestion after another',
      taps: [
        ['Coin', 'Eagle'],
        ['Eagle', 'Stork'],
      ],
      before: 'Coin',
    },
    {
      after: 'a tap over a corrected suggestion',
      taps: [
        ['Coin', 'Eagle'],
        ['Eagle 1913', 'Stork'],
      ],
      before: 'Eagle 1913',
    },
    {
      after: 'a tap once the suggestion was removed by hand',
      taps: [
        ['Coin', 'Eagle'],
        ['', 'Stork'],
      ],
      before: 'Coin',
    },
    {
      after: 'a tap on something else',
      taps: [
        ['Coin', 'Eagle'],
        ['Eagle', 'Eagle'],
      ],
      before: 'Coin',
    },
    {
      after: 'going back',
      taps: [
        ['Coin', 'Eagle'],
        ['Eagle', 'Coin'],
      ],
      before: '',
    },
    {
      after: 'going back from a corrected suggestion',
      taps: [
        ['Coin', 'Eagle'],
        ['Eagle 1913', 'Coin'],
      ],
      before: 'Eagle 1913',
    },
    {
      after: 'going back and tapping again',
      taps: [
        ['Coin', 'Eagle'],
        ['Eagle 1913', 'Coin'],
        ['Coin', 'Stork'],
      ],
      before: 'Coin',
    },
  ])('leads back to "$before" after $after', ({ taps, before }) => {
    expect(afterTaps(field, taps).before).toBe(before);
  });

  it('starts over once the value before is back', () => {
    expect(
      afterTaps(field, [
        ['Coin', 'Eagle'],
        ['Eagle', 'Coin'],
      ]),
    ).toEqual({ tapped: '', before: '' });
  });

  it('has nothing to go back to when only another field is filled', () => {
    expect(afterTaps(field, [['Coin', 'Coin']])).toEqual({
      tapped: '',
      before: '',
    });
  });
});
