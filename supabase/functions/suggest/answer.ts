import { MAX_OTHER_TITLES, MAX_SUGGESTED_TAGS } from './prompt.ts';
import { Refusal } from './refusal.ts';

export type Suggestion = {
  title: string | null;
  /** Further names for the same item, best first; empty without a title. */
  other_titles: string[];
  place: string | null;
  tags: string[];
  text: string | null;
};

type Field = { value: string | null; confidence: number };

// Title, tag and place as web/src/app/lib/textLimits.ts.
const MAX_LENGTH = { title: 300, tag: 100, place: 500, text: 1000 };
const LEAST_CONFIDENCE = 0.5;

const invalid = () => new Refusal('no_answer');

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** `value` if it is an object with exactly these keys. */
function exactly(value: unknown, keys: string[]): Record<string, unknown> {
  if (!isObject(value)) throw invalid();
  const sameKeys =
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.hasOwn(value, key));
  if (!sameKeys) throw invalid();
  return value;
}

function checkText(value: unknown, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength)
    throw invalid();
  return value.trim();
}

function checkField(field: unknown, maxLength: number): Field {
  const { value, confidence } = exactly(field, ['value', 'confidence']);
  if (typeof confidence !== 'number' || !(confidence >= 0 && confidence <= 1))
    throw invalid();
  if (value === null) return { value, confidence };
  return { value: checkText(value, maxLength), confidence };
}

const sureOf = ({ value, confidence }: Field) =>
  confidence < LEAST_CONFIDENCE ? null : value;

const folded = (text: string) => text.trim().toLowerCase();

// How the model says that it has no further tag; it must not cost the rest of the answer.
const isBlankTag = (tag: unknown) =>
  isObject(tag) && typeof tag.value === 'string' && !tag.value.trim();

function checkTags(tags: unknown): Field[] {
  if (!Array.isArray(tags) || tags.length > MAX_SUGGESTED_TAGS) throw invalid();
  const fields = tags
    .filter((tag) => !isBlankTag(tag))
    .map((tag) => checkField(tag, MAX_LENGTH.tag));
  if (fields.some(({ value }) => value === null)) throw invalid();
  return fields;
}

function checkOtherTitles(titles: unknown): string[] {
  if (!Array.isArray(titles) || titles.length > MAX_OTHER_TITLES)
    throw invalid();
  return titles.map((title) => checkText(title, MAX_LENGTH.title));
}

/** Each of `values` once, whatever its case, and none that `said` has already. */
function withoutRepeats(values: string[], said: string[]): string[] {
  const seen = new Set(said.map(folded));
  return values.filter((value) => {
    const known = seen.has(folded(value));
    seen.add(folded(value));
    return !known;
  });
}

function parseJson(answer: unknown): unknown {
  if (typeof answer !== 'string') return answer;
  try {
    return JSON.parse(answer);
  } catch {
    throw invalid();
  }
}

/** The suggestion in a model's answer; anything but exactly the shape asked for is no answer. */
export function suggestionFrom(
  answer: unknown,
  collection: string,
): Suggestion {
  const answered = exactly(parseJson(answer), [
    'text',
    'title',
    'other_titles',
    'tags',
    'place',
  ]);
  const title = sureOf(checkField(answered.title, MAX_LENGTH.title));
  const otherTitles = checkOtherTitles(answered.other_titles);
  const sureTags = checkTags(answered.tags)
    .map(sureOf)
    .filter((tag) => tag !== null);
  // A tag that only says what the collection's name does helps nobody find anything.
  const tags = withoutRepeats(sureTags, [collection]);
  return {
    title,
    // They come without a confidence of their own, so an unsure title takes them along.
    other_titles:
      title === null
        ? []
        : withoutRepeats(otherTitles, [title, collection, ...tags]),
    place: sureOf(checkField(answered.place, MAX_LENGTH.place)),
    tags,
    text: sureOf(checkField(answered.text, MAX_LENGTH.text)),
  };
}
