import type { ReadResult } from '../lib/pages';
import { supabase } from '../supabase';

/** What `take_suggestion()` (0048) allows in one UTC day: one account, and all of them together. */
export const SUGGESTIONS_PER_DAY = { account: 150, everyone: 600 };

export type SuggestionsLeft = { account: number; everyone: number };

// Asking the model waits for this count, so one that stalls must not hold it up for the client's own two minutes.
const TIMEOUT_MS = 5_000;

/** Whose day a count is: the account's own, or the one all accounts share. */
export type QuotaOwner = keyof SuggestionsLeft;

/** What is left of today's suggestions for the signed-in account and for everyone; `take_suggestion()` stays the check. */
export async function readSuggestionsLeft(): Promise<
  ReadResult<SuggestionsLeft>
> {
  const { data, error } = await supabase
    .rpc('suggestions_left')
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS))
    .single();
  if (error) return { data: null, error };
  return {
    data: { account: data.account_left, everyone: data.everyone_left },
    error: null,
  };
}
