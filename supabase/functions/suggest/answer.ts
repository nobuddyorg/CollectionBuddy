import { MAX_SUGGESTED_TAGS } from './prompt.ts';
import { Refusal } from './refusal.ts';

export type Suggestion = {
  title: string | null;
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

function checkField(field: unknown, maxLength: number): Field {
  const { value, confidence } = exactly(field, ['value', 'confidence']);
  if (typeof confidence !== 'number' || !(confidence >= 0 && confidence <= 1))
    throw invalid();
  if (value === null) return { value, confidence };
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength)
    throw invalid();
  return { value: value.trim(), confidence };
}

const sureOf = ({ value, confidence }: Field) =>
  confidence < LEAST_CONFIDENCE ? null : value;

const folded = (text: string) => text.trim().toLowerCase();

function checkTags(tags: unknown): Field[] {
  if (!Array.isArray(tags) || tags.length > MAX_SUGGESTED_TAGS) throw invalid();
  const fields = tags.map((tag) => checkField(tag, MAX_LENGTH.tag));
  if (fields.some(({ value }) => value === null)) throw invalid();
  return fields;
}

/** The tags the model is sure of, each once, without one that only says what the collection's name does. */
function usefulTags(fields: Field[], collection: string): string[] {
  const seen = new Set([folded(collection)]);
  return fields
    .map(sureOf)
    .filter((tag) => tag !== null)
    .filter((tag) => {
      const known = seen.has(folded(tag));
      seen.add(folded(tag));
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
  const { title, place, tags, text } = exactly(parseJson(answer), [
    'text',
    'title',
    'tags',
    'place',
  ]);
  return {
    title: sureOf(checkField(title, MAX_LENGTH.title)),
    place: sureOf(checkField(place, MAX_LENGTH.place)),
    tags: usefulTags(checkTags(tags), collection),
    text: sureOf(checkField(text, MAX_LENGTH.text)),
  };
}
