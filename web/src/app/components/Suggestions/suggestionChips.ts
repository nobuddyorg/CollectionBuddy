import type { Suggestion } from '../../data/suggestions';
import { MAX_DESCRIPTION_LENGTH, MAX_TAGS } from '../../lib/textLimits';
import { storedSpelling } from '../ItemForm/tagMatches';

type SuggestedTag = {
  tag: string;
  /** Whether no entry of the collection carries it yet. */
  isNew: boolean;
};

/** What is on offer for the form, each part a chip of its own. */
export type Chips = {
  /** Names to choose from, best first, while the form has taken none. */
  titles: string[];
  /** Names to swap to once it has. */
  otherTitles: string[];
  places: string[];
  tags: SuggestedTag[];
  texts: string[];
};

/** The form's fields a chip can fill. */
export type FormFields = {
  title: string;
  description: string;
  place: string;
  tags: string[];
};

export const MAX_TAG_CHIPS = 8;

// What German and English add to a word for more than one: Münze and Münzen, coin and coins.
const PLURAL_ENDINGS = ['', 'n', 'en', 'e', 'er', 's', 'es'];

// What may stand between the kind and the name: "Medaille Rheinfall", "Medaille: Rheinfall", "Medaille – Rheinfall".
const GAP = /[:,]?\s+(?:[–—-]\s+)?/g;

// "mit Adler" is what a description leaves behind, not a name.
const STARTS_LOWER_CASE = /^\p{Lowercase}/u;

const fold = (text: string) => text.trim().toLowerCase();

const isAmong = (value: string, values: string[]) =>
  values.some((other) => fold(other) === fold(value));

/** Whether two words are the same but for case or a plural ending. */
function sameKind(first: string, second: string): boolean {
  const [shorter, longer] = [fold(first), fold(second)].sort(
    (a, b) => a.length - b.length,
  );
  return PLURAL_ENDINGS.some((ending) => shorter + ending === longer);
}

/** Each value once whatever its case, as it is first spelled. */
function distinct(values: (string | null)[]): string[] {
  const kept: string[] = [];
  for (const value of values) {
    if (value !== null && !isAmong(value, kept)) kept.push(value);
  }
  return kept;
}

/** The name without the collection's kind in front, since every entry there is one; whole where that would leave nothing or only a fragment. */
function withoutKind(name: string, collection: string): string {
  const trimmed = name.trim();
  const gap = [...trimmed.matchAll(GAP)].find(({ index }) =>
    sameKind(trimmed.slice(0, index), collection),
  );
  if (!gap) return trimmed;
  const rest = trimmed.slice(gap.index + gap[0].length);
  return STARTS_LOWER_CASE.test(rest) ? trimmed : rest;
}

/** Each suggestion's title and then its further names, without those that say no more than the collection or a tag does. */
function namesOf(
  suggestions: Suggestion[],
  { collection, tags }: { collection: string; tags: string[] },
): string[] {
  return distinct(
    suggestions.flatMap(({ title, other_titles }) => [
      title === null ? null : withoutKind(title, collection),
      ...other_titles
        .map((name) => withoutKind(name, collection))
        .filter((name) => !sameKind(name, collection) && !isAmong(name, tags)),
    ]),
  );
}

/** The on-device suggestion first, then the model's: each tag once, in the collection's spelling, without its kind. */
export function mergeSuggestions({
  similar,
  read,
  collection,
  knownTags,
}: {
  /** From the collection's similar entries. */
  similar: Suggestion[];
  /** From the model that read the photo. */
  read: Suggestion[];
  /** The collection's name, which says what kind of thing it holds. */
  collection: string;
  knownTags: string[];
}): Chips {
  const all = [...similar, ...read];
  const known = [...knownTags, ...similar.flatMap(({ tags }) => tags)];
  const tags = distinct(
    all
      .flatMap((suggestion) => suggestion.tags)
      .map((tag) => storedSpelling(tag, known))
      .filter((tag) => !sameKind(tag, collection)),
  );
  return {
    titles: namesOf(all, { collection, tags }),
    otherTitles: [],
    places: distinct(all.map(({ place }) => place)),
    tags: tags
      .slice(0, MAX_TAG_CHIPS)
      .map((tag) => ({ tag, isNew: !known.includes(tag) })),
    texts: distinct(all.map(({ text }) => text)),
  };
}

/** The description with `text` below what it already says. */
export function withText(description: string, text: string): string {
  const written = description.trimEnd();
  return written ? `${written}\n\n${text}` : text;
}

/** The names on offer besides the form's own, to choose from or, once one was taken, to swap to. */
function namesLeft(
  { titles, otherTitles }: Chips,
  title: string,
): Pick<Chips, 'titles' | 'otherTitles'> {
  if (titles.length > 0 && !isAmong(title, titles)) {
    return { titles, otherTitles: [] };
  }
  return {
    titles: [],
    otherTitles: [...titles, ...otherTitles].filter(
      (name) => fold(name) !== fold(title),
    ),
  };
}

/** The chips the form has a use for: a place it took answers for every other, a name can still be swapped, and a text needs room. */
export function chipsLeft(chips: Chips, form: FormFields): Chips {
  return {
    ...namesLeft(chips, form.title),
    places: isAmong(form.place, chips.places) ? [] : chips.places,
    tags: chips.tags
      .filter(({ tag }) => !isAmong(tag, form.tags))
      .slice(0, MAX_TAGS - form.tags.length),
    texts: chips.texts.filter(
      (text) =>
        !form.description.includes(text) &&
        withText(form.description, text).length <= MAX_DESCRIPTION_LENGTH,
    ),
  };
}

/** How much there is to take: the names are one choice, and nothing any more once one of them is taken. */
export const countToTake = ({ titles, places, tags, texts }: Chips): number =>
  Math.min(titles.length, 1) + places.length + tags.length + texts.length;

/** What was taken so far and now is, each as suggested, so a correction in the form does not bring it back. */
export function withTaken(
  taken: FormFields,
  {
    chips,
    filled,
  }: {
    /** What was on offer, so nothing the form held already. */
    chips: Chips;
    /** The form with what was picked. */
    filled: FormFields;
  },
): FormFields {
  const names = [...chips.titles, ...chips.otherTitles];
  return {
    title: names.includes(filled.title) ? filled.title : taken.title,
    place: chips.places.includes(filled.place) ? filled.place : taken.place,
    tags: [
      ...taken.tags,
      ...chips.tags
        .map(({ tag }) => tag)
        .filter((tag) => filled.tags.includes(tag)),
    ],
    description: chips.texts
      .filter((text) => filled.description.includes(text))
      .reduce(withText, taken.description),
  };
}

/** The form with everything taken: the first name and the first place where there are several, and no swap of a name already taken. */
export function withAll(form: FormFields, chips: Chips): FormFields {
  return {
    title: chips.titles.at(0) ?? form.title,
    place: chips.places.at(0) ?? form.place,
    tags: [...form.tags, ...chips.tags.map(({ tag }) => tag)],
    description: chips.texts.reduce(withText, form.description),
  };
}
