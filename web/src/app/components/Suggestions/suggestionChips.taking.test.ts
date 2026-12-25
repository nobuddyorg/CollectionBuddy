import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { NOTHING_REPLACED } from './replacedValues';
import {
  chipsLeft,
  countToTake,
  mergeSuggestions,
  withAll,
  withTaken,
  type Chips,
  type FormFields,
  type Offer,
} from './suggestionChips';

const merge = (
  parts: Partial<Parameters<typeof mergeSuggestions>[0]> = {},
): Offer =>
  mergeSuggestions({
    similar: [],
    read: [],
    collection: 'Coins',
    knownTags: [],
    ...parts,
  });

const NO_CHIPS: Chips = {
  titles: [],
  replacingTitles: [],
  otherTitles: [],
  places: [],
  replacingPlaces: [],
  otherPlaces: [],
  previousTitle: '',
  previousPlace: '',
  tags: [],
  texts: [],
};
const EMPTY_FORM: FormFields = {
  title: '',
  place: '',
  tags: [],
  description: '',
};
const known = (tag: string) => ({ tag, isNew: false });

describe('withAll', () => {
  it('takes the first title and place, and adds the tags and the text', () => {
    expect(
      withAll(
        {
          title: '',
          place: '',
          tags: ['gift'],
          description: 'From my aunt.',
        },
        {
          ...NO_CHIPS,
          titles: ['Wilhelm II', 'Eagle'],
          places: ['Berlin', 'Prussia'],
          tags: [known('Silver'), known('Empire')],
          texts: ['5 MARK'],
        },
      ),
    ).toEqual({
      title: 'Wilhelm II',
      place: 'Berlin',
      tags: ['gift', 'Silver', 'Empire'],
      description: 'From my aunt.\n\n5 MARK',
    });
  });

  it('keeps the fields nothing is offered for', () => {
    const form: FormFields = {
      title: 'Coin',
      place: 'Bonn',
      tags: ['gift'],
      description: 'From my aunt.',
    };

    expect(withAll(form, NO_CHIPS)).toEqual(form);
  });

  it('adds no text that only repeats the title it takes', () => {
    expect(
      withAll(EMPTY_FORM, {
        ...NO_CHIPS,
        titles: ['Sailor Saturn'],
        texts: ['SAILOR / SATURN', '1994'],
      }),
    ).toEqual({ ...EMPTY_FORM, title: 'Sailor Saturn', description: '1994' });
  });

  it('keeps a name already taken, although there are others to swap to', () => {
    const form: FormFields = { ...EMPTY_FORM, title: 'Eagle' };

    expect(
      withAll(form, {
        ...NO_CHIPS,
        otherTitles: ['Wilhelm II'],
        places: ['Berlin'],
      }),
    ).toEqual({ ...form, place: 'Berlin' });
  });

  it('leaves nothing to take, and a title and a place of the form’s own as they are', () => {
    const text = fc
      .string({ minLength: 1 })
      .filter((value) => value === value.trim());
    const part = fc.option(text, { nil: null });
    const anySuggestion = fc.record({
      title: part,
      other_titles: fc.array(text, { maxLength: 2 }),
      place: part,
      tags: fc.array(text),
      text: part,
    });
    fc.assert(
      fc.property(
        anySuggestion,
        anySuggestion,
        fc.record({ title: part, place: part }),
        (similar, read, own) => {
          const form = {
            ...EMPTY_FORM,
            title: own.title ?? '',
            place: own.place ?? '',
          };
          const offered = merge({ similar: [similar], read: [read] });
          const chips = chipsLeft(offered, {
            form,
            taken: EMPTY_FORM,
            replaced: NOTHING_REPLACED,
          });
          const filled = withAll(form, chips);
          const taken = withTaken(EMPTY_FORM, { chips, filled });
          const left = chipsLeft(offered, {
            form: filled,
            taken,
            replaced: NOTHING_REPLACED,
          });
          expect(countToTake(left)).toBe(0);
          if (own.title !== null) expect(filled.title).toBe(own.title);
          if (own.place !== null) expect(filled.place).toBe(own.place);
        },
      ),
    );
  });
});

describe('withTaken', () => {
  const chips: Chips = {
    ...NO_CHIPS,
    titles: ['Wilhelm II', 'Eagle'],
    places: ['Berlin'],
    tags: [known('Silver'), known('Empire')],
    texts: ['5 MARK'],
  };

  it('adds each chip the form now holds', () => {
    expect(
      withTaken(EMPTY_FORM, {
        chips,
        filled: withAll({ ...EMPTY_FORM, tags: ['gift'] }, chips),
      }),
    ).toEqual({
      title: 'Wilhelm II',
      place: 'Berlin',
      tags: ['Silver', 'Empire'],
      description: '5 MARK',
    });
  });

  it('keeps what was taken before, whatever it was corrected to', () => {
    const taken: FormFields = {
      title: 'Wilhelm II',
      place: 'Berlin',
      tags: ['Silver'],
      description: '5 MARK',
    };

    expect(
      withTaken(taken, {
        chips: {
          ...NO_CHIPS,
          otherTitles: ['Eagle'],
          tags: [known('Empire'), known('Prussia')],
          texts: ['1913'],
        },
        filled: {
          title: 'Wilhelm II 1914',
          place: 'Potsdam',
          tags: ['gift', 'Empire'],
          description: '3 MARK',
        },
      }),
    ).toEqual({ ...taken, tags: ['Silver', 'Empire'] });
  });

  it('remembers a name and a place that replaced the form’s own', () => {
    expect(
      withTaken(EMPTY_FORM, {
        chips: {
          ...NO_CHIPS,
          replacingTitles: ['Eagle'],
          replacingPlaces: ['Berlin'],
        },
        filled: { ...EMPTY_FORM, title: 'Eagle', place: 'Berlin' },
      }),
    ).toEqual({ ...EMPTY_FORM, title: 'Eagle', place: 'Berlin' });
  });

  it('remembers the name and the place swapped to', () => {
    expect(
      withTaken(
        { ...EMPTY_FORM, title: 'Wilhelm II', place: 'Berlin' },
        {
          chips: {
            ...NO_CHIPS,
            otherTitles: ['Eagle'],
            otherPlaces: ['Prussia'],
          },
          filled: { ...EMPTY_FORM, title: 'Eagle', place: 'Prussia' },
        },
      ),
    ).toEqual({ ...EMPTY_FORM, title: 'Eagle', place: 'Prussia' });
  });

  it('forgets a name and a place once the one before it is back, so all are on offer again', () => {
    const taken: FormFields = {
      ...EMPTY_FORM,
      title: 'Eagle',
      place: 'Berlin',
      tags: ['Silver'],
    };

    expect(
      withTaken(taken, {
        chips: { ...NO_CHIPS, previousTitle: 'Coin', previousPlace: 'Bonn' },
        filled: { ...EMPTY_FORM, title: 'Coin', place: 'Bonn' },
      }),
    ).toEqual({ ...taken, title: '', place: '' });
  });

  it('remembers a name that was removed by hand when something else is taken', () => {
    const taken: FormFields = { ...EMPTY_FORM, title: 'Eagle' };

    expect(
      withTaken(taken, {
        chips: { ...NO_CHIPS, tags: [known('Silver')] },
        filled: { ...EMPTY_FORM, tags: ['Silver'] },
      }),
    ).toEqual({ ...taken, tags: ['Silver'] });
  });
});
