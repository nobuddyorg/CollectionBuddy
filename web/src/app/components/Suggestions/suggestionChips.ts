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
  titles: string[];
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
  const tags = all
    .flatMap((suggestion) => suggestion.tags)
    .map((tag) => storedSpelling(tag, known))
    .filter((tag) => !sameKind(tag, collection));
  return {
    titles: distinct(all.map(({ title }) => title)),
    places: distinct(all.map(({ place }) => place)),
    tags: distinct(tags)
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

/** The chips the form has a use for: a place it took answers for every other, and a text needs room. */
export function chipsLeft(chips: Chips, form: FormFields): Chips {
  return {
    titles: isAmong(form.title, chips.titles) ? [] : chips.titles,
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

export const chipCount = ({ titles, places, tags, texts }: Chips): number =>
  titles.length + places.length + tags.length + texts.length;

/** The form with every chip used, the first place where there are two. */
export function withAll(form: FormFields, chips: Chips): FormFields {
  return {
    title: chips.titles.at(0) ?? form.title,
    place: chips.places.at(0) ?? form.place,
    tags: [...form.tags, ...chips.tags.map(({ tag }) => tag)],
    description: chips.texts.reduce(withText, form.description),
  };
}
