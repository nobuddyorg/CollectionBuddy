import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Suggestion } from '../../data/suggestions';
import { MAX_DESCRIPTION_LENGTH, MAX_TAGS } from '../../lib/textLimits';
import { NOTHING_REPLACED, type ReplacedValues } from './replacedValues';
import {
  chipsLeft,
  countToReplace,
  countToTake,
  MAX_TAG_CHIPS,
  matchesOf,
  mergeSuggestions,
  progressOf,
  withText,
  type Chips,
  type FormFields,
  type Offer,
} from './suggestionChips';

const suggestion = (parts: Partial<Suggestion>): Suggestion => ({
  title: null,
  other_titles: [],
  place: null,
  tags: [],
  text: null,
  ...parts,
});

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

const tagsOf = (offer: Offer) => offer.tags.map(({ tag }) => tag);

const NO_OFFER: Offer = { titles: [], places: [], tags: [], texts: [] };
const NO_CHIPS: Chips = {
  ...NO_OFFER,
  replacingTitles: [],
  otherTitles: [],
  replacingPlaces: [],
  otherPlaces: [],
  previousTitle: '',
  previousPlace: '',
};
const EMPTY_FORM: FormFields = {
  title: '',
  place: '',
  tags: [],
  description: '',
};
const known = (tag: string) => ({ tag, isNew: false });

describe('mergeSuggestions', () => {
  it('has no chips before anything is suggested', () => {
    expect(merge()).toEqual(NO_OFFER);
    expect(merge({ read: [suggestion({})] })).toEqual(NO_OFFER);
  });

  it('makes a chip of each part, those of similar entries first', () => {
    expect(
      merge({
        similar: [suggestion({ place: 'Berlin', tags: ['Silver'] })],
        read: [
          suggestion({
            title: 'Wilhelm II 1913',
            place: 'Prussia',
            tags: ['Empire'],
            text: '5 MARK',
          }),
        ],
        knownTags: ['Silver', 'Empire'],
      }),
    ).toEqual({
      titles: ['Wilhelm II 1913'],
      places: ['Berlin', 'Prussia'],
      tags: [known('Silver'), known('Empire')],
      texts: ['5 MARK'],
    });
  });

  it('offers a place both sources name once', () => {
    const { places } = merge({
      similar: [suggestion({ place: 'Berlin' })],
      read: [suggestion({ place: ' berlin' })],
    });

    expect(places).toEqual(['Berlin']);
  });

  it('spells a tag as the collection does, and marks one it does not have as new', () => {
    const { tags } = merge({
      read: [suggestion({ tags: ['silver', 'Empire'] })],
      knownTags: ['Silver'],
    });

    expect(tags).toEqual([known('Silver'), { tag: 'Empire', isNew: true }]);
  });

  it('knows a tag of a similar entry although the collection’s tags could not be read', () => {
    const { tags } = merge({
      similar: [suggestion({ tags: ['Silver'] })],
      read: [suggestion({ tags: ['silver'] })],
    });

    expect(tags).toEqual([known('Silver')]);
  });

  it.each([
    ['Coins', 'coins'],
    ['Coins', 'Coin'],
    ['Münzen', 'Münze'],
    ['Briefmarke', 'Briefmarken'],
    ['Bild', 'Bilder'],
    ['Brief ', 'Briefe'],
    ['Watch', 'watches'],
    ['Uhr', 'Uhren'],
  ])('in “%s” drops the tag “%s”, which only repeats its kind', (name, tag) => {
    const { tags } = merge({
      collection: name,
      read: [suggestion({ tags: [tag] })],
      knownTags: [tag],
    });

    expect(tags).toEqual([]);
  });

  it('keeps a tag that only starts like the collection’s name', () => {
    const chips = merge({
      collection: 'Coins',
      read: [suggestion({ tags: ['Coinage', 'Coins of Rome'] })],
    });

    expect(tagsOf(chips)).toEqual(['Coinage', 'Coins of Rome']);
  });

  it('offers at most eight tags, however many there are, each once in any case', () => {
    const word = fc.constantFrom(...'abcdefghijklABCDEFGHIJKL');
    fc.assert(
      fc.property(
        fc.array(word),
        fc.array(word),
        fc.array(word),
        (similar, read, knownTags) => {
          const tags = tagsOf(
            merge({
              similar: [suggestion({ tags: similar })],
              read: [suggestion({ tags: read })],
              knownTags,
            }),
          );
          const folded = tags.map((tag) => tag.toLowerCase());
          const asked = [...similar, ...read].map((tag) => tag.toLowerCase());
          expect(folded).toEqual([...new Set(asked)].slice(0, MAX_TAG_CHIPS));
        },
      ),
    );
  });
});

describe('the names of mergeSuggestions', () => {
  const titlesIn = (collection: string, parts: Partial<Suggestion>) =>
    merge({ collection, read: [suggestion(parts)] }).titles;

  it('come in the model’s order, each once', () => {
    expect(
      titlesIn('Medaillen', {
        title: 'Storch in Elsass',
        other_titles: ['Wappen Elsass', 'storch in elsass'],
      }),
    ).toEqual(['Storch in Elsass', 'Wappen Elsass']);
  });

  it.each([
    ['Medaillen', 'Medaille U-Boot Typ XXI', 'U-Boot Typ XXI'],
    ['Medaillen', 'MEDAILLEN Rheinfall', 'Rheinfall'],
    ['Medaillen', ' Medaille: Rheinfall ', 'Rheinfall'],
    ['Medaillen', 'Medaille, Rheinfall', 'Rheinfall'],
    ['Medaillen', 'Medaille – Rheinfall', 'Rheinfall'],
    ['Medaillen', 'Medaille  –  Rheinfall', 'Rheinfall'],
    ['Coins', 'Coin - Roman eagle, 1913', 'Roman eagle, 1913'],
    ['Alte Münzen', 'Alte Münze Berlin', 'Berlin'],
    ['Medaillen', 'Medaille 1913 mit Adler', '1913 mit Adler'],
    ['Coins', 'Coin of Rome', 'Coin of Rome'],
    ['Medaillen', ' Medaille – mit Adler', 'Medaille – mit Adler'],
    ['Medaillen', 'Medaille über Ärmel', 'Medaille über Ärmel'],
    ['Medaillen', 'Medaille Übersee', 'Übersee'],
  ])('in “%s” turn “%s” into “%s”', (collection, name, shown) => {
    expect(titlesIn(collection, { title: name })).toEqual([shown]);
    expect(
      titlesIn(collection, { title: 'Adler', other_titles: [name] }),
    ).toEqual(['Adler', shown]);
  });

  it.each([
    ['only starts like the kind', 'Medaillenset Rheinfall'],
    ['joins the kind to another word', 'Medaillen-Set Rheinfall'],
    ['has the kind further on', 'Rheinfall Medaille'],
    ['is nothing but the kind', 'Medaille'],
    ['is another kind', 'Münze Rheinfall'],
    ['would leave a fragment', 'Medaille mit Adler'],
  ])('keep a title that %s', (_, title) => {
    expect(titlesIn('Medaillen', { title })).toEqual([title]);
  });

  it('are one where they differ only by the kind', () => {
    expect(
      titlesIn('Medaillen', {
        title: 'Medaille Rheinfall',
        other_titles: ['Rheinfall'],
      }),
    ).toEqual(['Rheinfall']);
  });

  it('leave out a further name that is only the kind or a tag on offer, but never the title', () => {
    const parts = { title: 'Elsass', tags: ['elsass', 'Tier'] };

    expect(
      titlesIn('Medaillen', {
        ...parts,
        other_titles: ['Medaille', 'Medaille Tier'],
      }),
    ).toEqual(['Elsass']);
  });

  it('leave out a further name that is a tag of a similar entry', () => {
    const { titles } = merge({
      similar: [suggestion({ tags: ['Eagle'] })],
      read: [suggestion({ title: 'Wilhelm II', other_titles: ['eagle'] })],
    });

    expect(titles).toEqual(['Wilhelm II']);
  });
});

describe('withText', () => {
  it('starts an empty description, and follows a written one after a blank line', () => {
    expect(withText(' \n', '5 MARK')).toBe('5 MARK');
    expect(withText('From my aunt.\n', '5 MARK')).toBe(
      'From my aunt.\n\n5 MARK',
    );
  });
});

describe('chipsLeft', () => {
  const offered: Offer = {
    titles: ['Wilhelm II'],
    places: ['Berlin', 'Prussia'],
    tags: [known('Silver'), known('Empire')],
    texts: ['5 MARK'],
  };
  const left = (
    form: Partial<FormFields>,
    {
      taken = {},
      replaced = {},
      ...parts
    }: Partial<Offer> & {
      taken?: Partial<FormFields>;
      replaced?: Partial<ReplacedValues>;
    } = {},
  ) =>
    chipsLeft(
      { ...offered, ...parts },
      {
        form: { ...EMPTY_FORM, ...form },
        taken: { ...EMPTY_FORM, ...taken },
        replaced: { ...NOTHING_REPLACED, ...replaced },
      },
    );

  it('offers everything to an empty form, and to one with a blank title and place', () => {
    const everything = { ...NO_CHIPS, ...offered };

    expect(left({})).toEqual(everything);
    expect(left({ title: ' ', place: ' ' })).toEqual(everything);
  });

  it('leaves out what the form holds already, in any case', () => {
    expect(
      left(
        {
          title: 'wilhelm ii ',
          place: 'berlin',
          tags: ['silver'],
          description: 'It reads 5 MARK.',
        },
        { places: ['Berlin'] },
      ),
    ).toEqual({ ...NO_CHIPS, tags: [known('Empire')] });
  });

  it('offers titles and places other than the form’s own only as replacements', () => {
    expect(left({ title: 'Coin', place: 'Bonn' })).toEqual({
      ...NO_CHIPS,
      replacingTitles: ['Wilhelm II'],
      replacingPlaces: ['Berlin', 'Prussia'],
      tags: offered.tags,
      texts: offered.texts,
    });
  });

  it('offers the rest as replacements too where the form’s own is one of those suggested', () => {
    expect(
      left(
        { title: 'alsace ', place: 'Prussia' },
        { titles: ['Stork', 'Alsace', 'Arms'] },
      ),
    ).toMatchObject({
      titles: [],
      replacingTitles: ['Stork', 'Arms'],
      otherTitles: [],
      places: [],
      replacingPlaces: ['Berlin'],
    });
  });

  it.each([
    ['as it is', 'Stork', ['Alsace', 'Arms']],
    ['corrected', 'Two storks', ['Alsace', 'Arms']],
    ['removed', '', ['Alsace', 'Arms']],
    ['typed over with another', 'Alsace', ['Arms']],
  ])(
    'offers the other names to swap to once one was taken, now %s',
    (_, title, otherTitles) => {
      expect(
        left(
          { title },
          { titles: ['Stork', 'Alsace', 'Arms'], taken: { title: 'Stork' } },
        ),
      ).toMatchObject({ titles: [], replacingTitles: [], otherTitles });
    },
  );

  it.each(['Berlin', 'Potsdam', ''])(
    'offers the other places to swap to once one was taken, although the form now has "%s"',
    (place) => {
      expect(left({ place }, { taken: { place: 'Berlin' } })).toMatchObject({
        places: [],
        replacingPlaces: [],
        otherPlaces: ['Prussia'],
      });
    },
  );

  it('offers the title and the place a tap replaced to go back to, not as suggestions', () => {
    expect(
      left(
        { title: 'Stork', place: 'Berlin' },
        {
          titles: ['Stork', 'Alsace', 'Arms'],
          taken: { title: 'Stork', place: 'Berlin' },
          replaced: {
            title: { tapped: 'Stork', before: 'Alsace' },
            place: { tapped: 'Berlin', before: 'Potsdam' },
          },
        },
      ),
    ).toMatchObject({
      otherTitles: ['Arms'],
      replacingPlaces: [],
      otherPlaces: ['Prussia'],
      previousTitle: 'Alsace',
      previousPlace: 'Potsdam',
    });
  });

  it('offers a replaced place once, also where a new answer names it', () => {
    expect(
      left(
        { place: 'Prussia' },
        { replaced: { place: { tapped: 'Prussia', before: 'Berlin' } } },
      ),
    ).toMatchObject({ replacingPlaces: [], previousPlace: 'Berlin' });
  });

  it('offers no way back to what the form has again', () => {
    expect(
      left(
        { title: 'coin ', place: 'Potsdam' },
        {
          replaced: {
            title: { tapped: 'Stork', before: 'Coin' },
            place: { tapped: 'Berlin', before: 'Potsdam' },
          },
        },
      ),
    ).toMatchObject({ previousTitle: '', previousPlace: '' });
  });

  it('offers no tag and no text again that was taken and then removed', () => {
    expect(
      left({}, { taken: { tags: ['Silver'], description: '5 MARK' } }),
    ).toMatchObject({ tags: [known('Empire')], texts: [] });
  });

  it('offers no more tags than the entry has room for, without counting those taken before', () => {
    const tags = Array.from({ length: MAX_TAGS - 1 }, (_, n) => `tag${n}`);

    expect(tagsOf(left({ tags }))).toEqual(['Silver']);
    expect(tagsOf(left({ tags }, { taken: { tags: ['Silver'] } }))).toEqual([
      'Empire',
    ]);
    expect(tagsOf(left({ tags: [...tags, 'last'] }))).toEqual([]);
  });

  it.each<[string, Partial<FormFields>, Partial<FormFields>]>([
    ['the form’s title', { title: 'sailor saturn' }, {}],
    ['a title taken and then corrected', {}, { title: 'Sailor Saturn' }],
  ])('offers no text that only repeats %s', (_, form, taken) => {
    const texts = ['Sailor Saturn', 'SAILOR / SATURN', 'Sailor Saturn / 1994'];

    expect(left(form, { texts, taken }).texts).toEqual([
      'Sailor Saturn / 1994',
    ]);
  });

  it('offers a text that repeats a title the form does not have', () => {
    expect(left({ title: 'Card 5' }, { texts: ['Wilhelm II'] }).texts).toEqual([
      'Wilhelm II',
    ]);
  });

  it('offers a text only as long as the description has room for it', () => {
    const room = MAX_DESCRIPTION_LENGTH - '\n\n5 MARK'.length;

    expect(left({ description: 'x'.repeat(room) }).texts).toEqual(['5 MARK']);
    expect(left({ description: 'x'.repeat(room + 1) }).texts).toEqual([]);
  });
});

describe('matchesOf', () => {
  const offered: Offer = {
    titles: ['Wilhelm II'],
    places: ['Berlin'],
    tags: [],
    texts: [],
  };
  const matches = (
    form: Partial<FormFields>,
    {
      taken = {},
      chips = {},
    }: { taken?: Partial<FormFields>; chips?: Partial<Chips> } = {},
  ) =>
    matchesOf({
      offered,
      chips: { ...NO_CHIPS, ...chips },
      form: { ...EMPTY_FORM, ...form },
      taken: { ...EMPTY_FORM, ...taken },
    });

  it('tells the title and the place the form had already, each on its own', () => {
    expect(matches({ title: 'wilhelm ii' })).toEqual({
      title: true,
      place: false,
    });
    expect(matches({ title: 'Coin', place: 'Berlin' })).toEqual({
      title: false,
      place: true,
    });
  });

  it.each([
    [
      'taken from the suggestions',
      { taken: { title: 'Wilhelm II', place: 'Berlin' } },
    ],
    [
      'shown beside another to replace it',
      { chips: { replacingTitles: ['Eagle'], replacingPlaces: ['Prussia'] } },
    ],
    [
      'shown beside the one before it',
      { chips: { previousTitle: 'Coin', previousPlace: 'Bonn' } },
    ],
  ])('says nothing of a title and a place %s', (_, state) => {
    expect(matches({ title: 'Wilhelm II', place: 'Berlin' }, state)).toEqual({
      title: false,
      place: false,
    });
  });
});

describe('countToTake', () => {
  const count = (parts: Partial<Chips>) =>
    countToTake({ ...NO_CHIPS, ...parts });

  it('counts several names or places as one, and none to swap to', () => {
    expect(count({ titles: ['a', 'b', 'c'] })).toBe(1);
    expect(count({ places: ['a', 'b'] })).toBe(1);
    expect(count({ otherTitles: ['b'], otherPlaces: ['c'] })).toBe(0);
  });

  it('counts none that would replace something', () => {
    expect(count({ replacingTitles: ['a'], replacingPlaces: ['b'] })).toBe(0);
  });

  it('counts every other chip', () => {
    expect(
      count({
        titles: ['a'],
        places: ['b'],
        tags: [known('d'), known('e'), known('f')],
        texts: ['g', 'h', 'i', 'j'],
      }),
    ).toBe(9);
  });
});

describe('countToReplace', () => {
  it('counts several names or places as one, and nothing that replaces nothing', () => {
    expect(
      countToReplace({
        titles: ['a'],
        replacingTitles: ['b', 'c'],
        otherTitles: ['d'],
        places: ['e'],
        replacingPlaces: ['f', 'g'],
        otherPlaces: ['l'],
        previousTitle: 'h',
        previousPlace: 'i',
        tags: [known('j')],
        texts: ['k'],
      }),
    ).toBe(2);
    expect(countToReplace(NO_CHIPS)).toBe(0);
  });
});

describe('progressOf', () => {
  const offered: Offer = { ...NO_OFFER, places: ['Berlin'], texts: ['5 MARK'] };
  const progress = (chips: Partial<Chips>, taken: Partial<FormFields> = {}) =>
    progressOf({
      offered,
      chips: { ...NO_CHIPS, ...chips },
      taken: { ...EMPTY_FORM, ...taken },
    });

  it('counts what is left, with what would replace something', () => {
    expect(progress({ texts: ['5 MARK'] })).toEqual({ kind: 'pick', count: 1 });
    expect(
      progress({ texts: ['5 MARK'], replacingPlaces: ['Berlin'] }),
    ).toEqual({ kind: 'pick', count: 2 });
  });

  it('says so once only replacements are left', () => {
    expect(
      progress({ replacingPlaces: ['Berlin'] }, { description: '5 MARK' }),
    ).toEqual({ kind: 'replace', count: 1 });
  });

  it.each<Partial<FormFields>>([
    { title: 'Wilhelm II' },
    { place: 'Berlin' },
    { description: '5 MARK' },
    { tags: ['Silver'] },
  ])('is through once nothing is left and the form took %o', (taken) => {
    expect(progress({ otherTitles: ['Eagle'] }, taken)).toEqual({
      kind: 'used',
    });
  });

  it('tells an entry that had it all from an answer without suggestions', () => {
    expect(progress({})).toEqual({ kind: 'held' });
    expect(
      progressOf({ offered: NO_OFFER, chips: NO_CHIPS, taken: EMPTY_FORM }),
    ).toEqual({ kind: 'nothing' });
  });
});
