import type { QuotaOwner, SuggestionsLeft } from '../../data/suggestionsLeft';

/** Today's quota; `startsAgain` is when a new day fills it, in epoch milliseconds. */
export type SuggestionQuota =
  | { kind: 'loading' }
  | { kind: 'unknown'; startsAgain: number }
  | { kind: 'left'; owner: QuotaOwner; count: number; startsAgain: number }
  | { kind: 'spent'; owner: QuotaOwner; startsAgain: number };

const DAY_MS = 24 * 60 * 60 * 1000;

/** The next midnight UTC, when the database and Cloudflare both begin a new day; at midnight, the one after. */
export const nextUtcMidnight = (now: number): number =>
  (Math.floor(now / DAY_MS) + 1) * DAY_MS;

/** The smaller of the two counts, which is how many the account can still have. */
export function quotaOf(
  left: SuggestionsLeft,
  startsAgain: number,
): SuggestionQuota {
  const owner = left.account <= left.everyone ? 'account' : 'everyone';
  const count = left[owner];
  if (count === 0) return { kind: 'spent', owner, startsAgain };
  return { kind: 'left', owner, count, startsAgain };
}

/** A failed read says nothing new: the same day stays used up once it was known to be. */
export const unlessKnownSpent = (
  read: SuggestionQuota,
  known: SuggestionQuota,
): SuggestionQuota =>
  read.kind === 'unknown' &&
  known.kind === 'spent' &&
  known.startsAgain === read.startsAgain
    ? known
    : read;

/** The time of day on the reader's own clock. */
export const clockTime = (time: number, locale: string): string =>
  new Date(time).toLocaleTimeString(locale, { timeStyle: 'short' });
