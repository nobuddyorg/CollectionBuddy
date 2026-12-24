import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import type { Suggestion } from '../../data/suggestions';
import { MAX_DESCRIPTION_LENGTH, MAX_TAGS } from '../../lib/textLimits';
import {
  chipsLeft,
  countToTake,
  MAX_TAG_CHIPS,
  mergeSuggestions,
  withAll,
  withTaken,
  withText,
  type Chips,
  type FormFields,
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
): Chips =>
  mergeSuggestions({
    similar: [],
    read: [],
    collection: 'Coins',
    knownTags: [],
    ...parts,
  });

const tagsOf = (chips: Chips) => chips.tags.map(({ tag }) => tag);

const NO_CHIPS: Chips = {
  titles: [],
  otherTitles: [],
  places: [],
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

describe('mergeSuggestions', () => {
  it('has no chips before anything is suggested', () => {
    expect(merge()).toEqual(NO_CHIPS);
    expect(merge({ read: [suggestion({})] })).toEqual(NO_CHIPS);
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
      otherTitles: [],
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
  const chips: Chips = {
    titles: ['Wilhelm II'],
    otherTitles: [],
    places: ['Berlin', 'Prussia'],
    tags: [known('Silver'), known('Empire')],
    texts: ['5 MARK'],
  };

  it('offers everything to an empty form', () => {
    expect(chipsLeft(chips, EMPTY_FORM)).toEqual(chips);
  });

  it('leaves out what the form holds already, in any case', () => {
    expect(
      chipsLeft(chips, {
        title: 'wilhelm ii ',
        place: 'berlin',
        tags: ['silver'],
        description: 'It reads 5 MARK.',
      }),
    ).toEqual({ ...NO_CHIPS, tags: [known('Empire')] });
  });

  it('still offers a title and a place to replace others', () => {
    const left = chipsLeft(chips, {
      ...EMPTY_FORM,
      title: 'Coin',
      place: 'Bonn',
    });

    expect(left.titles).toEqual(['Wilhelm II']);
    expect(left.places).toEqual(['Berlin', 'Prussia']);
  });

  it('offers the names not taken to swap to, best first, whichever was taken', () => {
    const named = { ...chips, titles: ['Stork', 'Alsace', 'Arms'] };
    const swaps = (title: string) => {
      const { titles, otherTitles } = chipsLeft(named, {
        ...EMPTY_FORM,
        title,
      });
      expect(titles).toEqual([]);
      return otherTitles;
    };

    expect(swaps('alsace ')).toEqual(['Stork', 'Arms']);
    expect(swaps('Stork')).toEqual(['Alsace', 'Arms']);
  });

  it('goes on offering a swap when the name taken is corrected, or another typed', () => {
    const named = { ...chips, titles: ['Stork', 'Alsace', 'Arms'] };
    const left = (form: string, taken: string) =>
      chipsLeft(chipsLeft(named, { ...EMPTY_FORM, title: form }), {
        ...EMPTY_FORM,
        title: taken,
      });

    expect(left('Two storks', 'Stork')).toMatchObject({
      titles: [],
      otherTitles: ['Alsace', 'Arms'],
    });
    expect(left('Alsace', 'Stork').otherTitles).toEqual(['Arms']);
    expect(left('Two storks', '')).toMatchObject({
      titles: ['Stork', 'Alsace', 'Arms'],
      otherTitles: [],
    });
  });

  it('offers no more tags than the entry has room for', () => {
    const tags = Array.from({ length: MAX_TAGS - 1 }, (_, n) => `tag${n}`);

    expect(tagsOf(chipsLeft(chips, { ...EMPTY_FORM, tags }))).toEqual([
      'Silver',
    ]);
    expect(
      tagsOf(chipsLeft(chips, { ...EMPTY_FORM, tags: [...tags, 'last'] })),
    ).toEqual([]);
  });

  it('offers a text only as long as the description has room for it', () => {
    const room = '\n\n5 MARK'.length;
    const left = (length: number) =>
      chipsLeft(chips, { ...EMPTY_FORM, description: 'x'.repeat(length) })
        .texts;

    expect(left(MAX_DESCRIPTION_LENGTH - room)).toEqual(['5 MARK']);
    expect(left(MAX_DESCRIPTION_LENGTH - room + 1)).toEqual([]);
  });
});

describe('countToTake', () => {
  it('counts several names as one, and none to swap to', () => {
    expect(countToTake({ ...NO_CHIPS, titles: ['a', 'b', 'c'] })).toBe(1);
    expect(countToTake({ ...NO_CHIPS, otherTitles: ['b', 'c'] })).toBe(0);
  });

  it('counts every other chip', () => {
    expect(
      countToTake({
        ...NO_CHIPS,
        titles: ['a'],
        places: ['b', 'c'],
        tags: [known('d'), known('e'), known('f')],
        texts: ['g', 'h', 'i', 'j'],
      }),
    ).toBe(10);
  });
});

describe('withAll', () => {
  it('replaces the title and the place, and adds the tags and the text', () => {
    expect(
      withAll(
        {
          title: 'Coin',
          place: 'Bonn',
          tags: ['gift'],
          description: 'From my aunt.',
        },
        {
          titles: ['Wilhelm II', 'Eagle'],
          otherTitles: [],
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

  it('leaves nothing to take', () => {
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
      fc.property(anySuggestion, anySuggestion, (similar, read) => {
        const chips = merge({ similar: [similar], read: [read] });
        const filled = withAll(EMPTY_FORM, chipsLeft(chips, EMPTY_FORM));
        expect(countToTake(chipsLeft(chips, filled))).toBe(0);
      }),
    );
  });
});

describe('withTaken', () => {
  const chips: Chips = {
    titles: ['Wilhelm II', 'Eagle'],
    otherTitles: [],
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

  it('remembers the name swapped to', () => {
    expect(
      withTaken(
        { ...EMPTY_FORM, title: 'Wilhelm II' },
        {
          chips: { ...NO_CHIPS, otherTitles: ['Eagle'] },
          filled: { ...EMPTY_FORM, title: 'Eagle' },
        },
      ).title,
    ).toBe('Eagle');
  });
});
