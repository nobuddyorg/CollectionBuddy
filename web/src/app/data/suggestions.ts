import { compressPhoto } from '../lib/imageCompression';
import { FunctionsFetchError, supabase } from '../supabase';
import type { SuggestionBlocker } from './suggestionOptIn';
import type { QuotaOwner } from './suggestionsLeft';

/** What the `suggest` function reads from a photo; null or empty where it is not sure. */
export type Suggestion = {
  title: string | null;
  /** Further names for the same item, best first. */
  other_titles: string[];
  place: string | null;
  tags: string[];
  text: string | null;
};

export type SuggestionFailure =
  'unavailable' | 'unreadable_photo' | 'no_answer';

export type SuggestionOutcome =
  | { kind: 'answered'; suggestion: Suggestion }
  | { kind: 'failed'; failure: SuggestionFailure }
  | { kind: 'spent'; owner: QuotaOwner }
  | { kind: 'blocked'; blocker: SuggestionBlocker };

export type SuggestionQuestion = {
  photo: File;
  categoryId: string;
  /** The collection's name. */
  collection: string;
  /** The collection's tags, most used first. */
  tags: string[];
  language: 'de' | 'en';
};

const PHOTO_SIZE = 1000;
const MAX_TAGS_SENT = 100;
const ANSWER_TIMEOUT_MS = 45_000;

const failed = (failure: SuggestionFailure): SuggestionOutcome => ({
  kind: 'failed',
  failure,
});

const NO_ANSWER = failed('no_answer');

const REFUSAL_BY_CODE = new Map<string, SuggestionOutcome>([
  ['account_limit', { kind: 'spent', owner: 'account' }],
  ['project_limit', { kind: 'spent', owner: 'everyone' }],
  ['switched_off', { kind: 'blocked', blocker: 'off' }],
  ['owner_off', { kind: 'blocked', blocker: 'owner_off' }],
  ['no_access', { kind: 'blocked', blocker: 'no_access' }],
  ['photo_too_large', failed('unreadable_photo')],
  ['unsupported_photo', failed('unreadable_photo')],
]);

/** Why no response came: an AbortError is the time limit above, and any other failed connection may be a function not deployed, whose hosted 404 a browser reports only as that. */
const failureWithoutResponse = (error: unknown) =>
  error instanceof FunctionsFetchError &&
  (error.context as Error).name !== 'AbortError'
    ? failed('unavailable')
    : NO_ANSWER;

async function refusalOf(response: Response): Promise<SuggestionOutcome> {
  // Deployed without its key, or not at all where a 404 can be read, as on the local stack: to the person the same.
  if (response.status === 404 || response.status === 503) {
    return failed('unavailable');
  }
  try {
    const { error } = (await response.json()) as { error: string };
    return REFUSAL_BY_CODE.get(error) ?? NO_ANSWER;
  } catch {
    // Not the function's own JSON: something in front of it answered.
    return NO_ANSWER;
  }
}

/** Sends a reduced copy of the photo, without its embedded data or file name; throws only once `signal` is aborted. */
export async function askForSuggestion(
  { photo, categoryId, collection, tags, language }: SuggestionQuestion,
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
  body.append('category', categoryId);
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
  const refusal = answer.response
    ? await refusalOf(answer.response)
    : failureWithoutResponse(answer.error);
  if (!answer.response || refusal === NO_ANSWER) {
    console.error('The photo suggestion got no answer', answer.error);
  }
  return refusal;
}
