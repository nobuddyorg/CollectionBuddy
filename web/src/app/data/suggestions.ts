import { compressPhoto } from '../lib/imageCompression';
import { supabase } from '../supabase';

/** What the `suggest` function reads from a photo; null or empty where it is not sure. */
export type Suggestion = {
  title: string | null;
  place: string | null;
  tags: string[];
  text: string | null;
};

export type SuggestionFailure =
  | 'account_limit'
  | 'project_limit'
  | 'unavailable'
  | 'unreadable_photo'
  | 'no_answer';

export type SuggestionOutcome =
  | { kind: 'answered'; suggestion: Suggestion }
  | { kind: 'failed'; failure: SuggestionFailure };

export type SuggestionQuestion = {
  photo: File;
  /** The collection's name. */
  collection: string;
  /** The collection's tags, most used first. */
  tags: string[];
  language: 'de' | 'en';
};

const PHOTO_SIZE = 1000;
const MAX_TAGS_SENT = 100;
const ANSWER_TIMEOUT_MS = 45_000;

const FAILURE_BY_CODE = new Map<string, SuggestionFailure>([
  ['account_limit', 'account_limit'],
  ['project_limit', 'project_limit'],
  ['photo_too_large', 'unreadable_photo'],
  ['unsupported_photo', 'unreadable_photo'],
]);

async function failureOf(
  response: Response | undefined,
): Promise<SuggestionFailure> {
  if (!response) return 'no_answer';
  // Not deployed, or deployed without its key: to the person the same.
  if (response.status === 404 || response.status === 503) return 'unavailable';
  try {
    const { error } = (await response.json()) as { error: string };
    return FAILURE_BY_CODE.get(error) ?? 'no_answer';
  } catch {
    // Not the function's own JSON: something in front of it answered.
    return 'no_answer';
  }
}

const failed = (failure: SuggestionFailure): SuggestionOutcome => ({
  kind: 'failed',
  failure,
});

/** Sends a reduced copy of the photo, without its embedded data or file name; throws only once `signal` is aborted. */
export async function askForSuggestion(
  { photo, collection, tags, language }: SuggestionQuestion,
  signal: AbortSignal,
): Promise<SuggestionOutcome> {
  let reduced: File;
  try {
    reduced = await compressPhoto(photo, { maxWidthOrHeight: PHOTO_SIZE });
  } catch (error: unknown) {
    console.error('The photo to suggest from could not be read', error);
    return failed('unreadable_photo');
  }
  signal.throwIfAborted();
  const body = new FormData();
  body.append('photo', reduced, 'photo');
  body.append('collection', collection);
  body.append('tags', JSON.stringify(tags.slice(0, MAX_TAGS_SENT)));
  body.append('language', language);
  const answer = await supabase.functions.invoke<Suggestion>('suggest', {
    body,
    signal,
    timeout: ANSWER_TIMEOUT_MS,
  });
  signal.throwIfAborted();
  if (answer.data !== null) {
    return { kind: 'answered', suggestion: answer.data };
  }
  const failure = await failureOf(answer.response);
  if (failure === 'no_answer') {
    console.error('The photo suggestion got no answer', answer.error);
  }
  return failed(failure);
}
