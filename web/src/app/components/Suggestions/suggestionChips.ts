import type { Suggestion } from '../../data/suggestions';
import { MAX_DESCRIPTION_LENGTH, MAX_TAGS } from '../../lib/textLimits';
import { storedSpelling } from '../ItemForm/tagMatches';
import type { ReplacedValues } from './replacedValues';

type SuggestedTag = {
  tag: string;
  /** Whether no entry of the collection carries it yet. */
  isNew: boolean;
};

/** Everything suggested, whether or not the form has it. */
export type Offer = {
  /** Best first. */
  titles: string[];
  places: string[];
  tags: SuggestedTag[];
  texts: string[];
};

/** What the form has a use for, each part a chip of its own; its titles and places are for a form without one. */
export type Chips = Offer & {
  /** Names that would replace a title of the form's own. */
  replacingTitles: string[];
  /** Names to swap to once a suggested one was taken. */
  otherTitles: string[];
  /** The same for places. */
  replacingPlaces: string[];
  otherPlaces: string[];
  /** The title and the place a tap replaced, to go back to; each empty for none. */
  previousTitle: string;
  previousPlace: string;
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
}): Offer {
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

/** The values besides the form's own for a field that takes one: to fill it, to replace what it has, or to swap to once one was taken. */
function sortedByUse(
  values: string[],
  { own, taken, previous }: { own: string; taken: string; previous: string },
): Record<'filling' | 'replacing' | 'swapping', string[]> {
  const others = values.filter(
    (value) => !isAmong(value, [own, taken, previous]),
  );
  const sorted = { filling: [], replacing: [], swapping: [] };
  if (taken) return { ...sorted, swapping: others };
  if (own.trim()) return { ...sorted, replacing: others };
  return { ...sorted, filling: others };
}

/** Whether the text on the item is only one of `titles`, printed on one line or on several. */
const saysOnlyTitle = (text: string, titles: string[]) =>
  isAmong(text.replaceAll(' / ', ' '), titles);

/** The value a tap replaced, unless the form has it again. */
const toGoBackTo = (before: string, own: string) =>
  isAmong(before, [own]) ? '' : before;

/** What is left of the offer for the form: nothing it has or took, and a text only where there is room. */
export function chipsLeft(
  offered: Offer,
  {
    form,
    taken,
    replaced,
  }: { form: FormFields; taken: FormFields; replaced: ReplacedValues },
): Chips {
  const previousTitle = toGoBackTo(replaced.title.before, form.title);
  const previousPlace = toGoBackTo(replaced.place.before, form.place);
  const titles = sortedByUse(offered.titles, {
    own: form.title,
    taken: taken.title,
    previous: previousTitle,
  });
  const places = sortedByUse(offered.places, {
    own: form.place,
    taken: taken.place,
    previous: previousPlace,
  });
  return {
    titles: titles.filling,
    replacingTitles: titles.replacing,
    otherTitles: titles.swapping,
    places: places.filling,
    replacingPlaces: places.replacing,
    otherPlaces: places.swapping,
    previousTitle,
    previousPlace,
    tags: offered.tags
      .filter(({ tag }) => !isAmong(tag, [...form.tags, ...taken.tags]))
      .slice(0, MAX_TAGS - form.tags.length),
    texts: offered.texts.filter(
      (text) =>
        !saysOnlyTitle(text, [form.title, taken.title]) &&
        !form.description.includes(text) &&
        !taken.description.includes(text) &&
        withText(form.description, text).length <= MAX_DESCRIPTION_LENGTH,
    ),
  };
}

/** Whether a suggested title or place is the form's own, with nothing about that field on offer to show it. */
export type Matches = { title: boolean; place: boolean };

export function matchesOf({
  offered,
  chips,
  form,
  taken,
}: {
  offered: Offer;
  /** What is left of it. */
  chips: Chips;
  form: FormFields;
  taken: FormFields;
}): Matches {
  return {
    title:
      isAmong(form.title, offered.titles) &&
      !taken.title &&
      !chips.previousTitle &&
      chips.replacingTitles.length === 0,
    place:
      isAmong(form.place, offered.places) &&
      !taken.place &&
      !chips.previousPlace &&
      chips.replacingPlaces.length === 0,
  };
}

/** Several values for a field that takes one are one choice. */
const countChoice = (values: string[]) => Math.min(values.length, 1);

/** How much there is to take without replacing anything. */
export const countToTake = ({ titles, places, tags, texts }: Offer): number =>
  countChoice(titles) + countChoice(places) + tags.length + texts.length;

/** How much would replace a title or a place of the form's own. */
export const countToReplace = ({
  replacingTitles,
  replacingPlaces,
}: Chips): number =>
  countChoice(replacingTitles) + countChoice(replacingPlaces);

/** How far picking has come: how many are left, all of them or only ones that replace, or why none is. */
export type Progress =
  | { kind: 'pick' | 'replace'; count: number }
  | { kind: 'used' | 'held' | 'nothing' };

export function progressOf({
  offered,
  chips,
  taken,
}: {
  offered: Offer;
  /** What is left of it. */
  chips: Chips;
  taken: FormFields;
}): Progress {
  const toTake = countToTake(chips);
  const toReplace = countToReplace(chips);
  if (toTake > 0) return { kind: 'pick', count: toTake + toReplace };
  if (toReplace > 0) return { kind: 'replace', count: toReplace };
  if (countToTake(offered) === 0) return { kind: 'nothing' };
  const tookAny =
    taken.title || taken.place || taken.description || taken.tags.length > 0;
  return { kind: tookAny ? 'used' : 'held' };
}

/** The name taken last; none once the one before it is back, so all are on offer again. */
function takenName(
  filled: string,
  {
    names,
    previous,
    taken,
  }: { names: string[]; previous: string; taken: string },
): string {
  if (names.includes(filled)) return filled;
  return filled !== '' && filled === previous ? '' : taken;
}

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
  const names = [
    ...chips.titles,
    ...chips.replacingTitles,
    ...chips.otherTitles,
  ];
  const places = [
    ...chips.places,
    ...chips.replacingPlaces,
    ...chips.otherPlaces,
  ];
  return {
    title: takenName(filled.title, {
      names,
      previous: chips.previousTitle,
      taken: taken.title,
    }),
    place: takenName(filled.place, {
      names: places,
      previous: chips.previousPlace,
      taken: taken.place,
    }),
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

/** The form with everything taken that replaces nothing: the first name and the first place where there are several. */
export function withAll(form: FormFields, chips: Chips): FormFields {
  const title = chips.titles.at(0) ?? form.title;
  return {
    title,
    place: chips.places.at(0) ?? form.place,
    tags: [...form.tags, ...chips.tags.map(({ tag }) => tag)],
    description: chips.texts
      .filter((text) => !saysOnlyTitle(text, [title]))
      .reduce(withText, form.description),
  };
}
