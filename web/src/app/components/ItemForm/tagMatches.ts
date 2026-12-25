import { MAX_TAGS } from '../../lib/textLimits';

const MAX_MATCHES = 8;

const WORD = /[\p{L}\p{N}]+/gu;

/** Without case or accents, so "munze" finds "Münze"; upper case, as only that turns ß into SS. */
function fold(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
}

function startsAWord(text: string, query: string): boolean {
  return [...text.matchAll(WORD)].some((word) =>
    text.startsWith(query, word.index),
  );
}

/** The known tags containing what was typed: at the start of a word first, then anywhere, each in the order `known` has them. */
export function matchingTags({
  typed,
  known,
  taken,
}: {
  typed: string;
  known: string[];
  taken: string[];
}): string[] {
  const query = fold(typed.trim());
  if (!query) return [];
  const takenInAnyCase = new Set(taken.map((tag) => tag.toLowerCase()));
  const containing = known.filter(
    (tag) =>
      fold(tag).includes(query) && !takenInAnyCase.has(tag.toLowerCase()),
  );
  const atWordStart = containing.filter((tag) => startsAWord(fold(tag), query));
  const elsewhere = containing.filter((tag) => !atWordStart.includes(tag));
  return [...atWordStart, ...elsewhere].slice(0, MAX_MATCHES);
}

/** The tag as the collection already spells it when only the case differs, or else as it is. */
export function storedSpelling(tag: string, known: string[]): string {
  if (known.includes(tag)) return tag;
  const lowerCased = tag.toLowerCase();
  return known.find((stored) => stored.toLowerCase() === lowerCased) ?? tag;
}

/** `tags` with one more, unless it is empty, there already or past the limit. */
export function withTypedTag(tags: string[], typed: string): string[] {
  if (!typed || tags.includes(typed) || tags.length >= MAX_TAGS) return tags;
  return [...tags, typed];
}
