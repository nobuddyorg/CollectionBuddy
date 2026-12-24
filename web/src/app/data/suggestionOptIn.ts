import type { ReadResult } from '../lib/pages';
import { supabase } from '../supabase';

/** Why no photo may be sent from a collection: the person's own switch, its owner's, or no right to add entries there. */
export type SuggestionBlocker = 'off' | 'owner_off' | 'no_access';

export type SuggestionPermission = 'allowed' | SuggestionBlocker;

// The switch and the Suggest button wait for these, so one that stalls must not hold them up for the client's own two minutes.
const TIMEOUT_MS = 10_000;

const optIns = () => supabase.from('suggestion_opt_ins');

/** Whether the account has suggestions from photos on, on whatever device it turned them on. */
export async function readSuggestionOptIn(
  userId: string,
): Promise<ReadResult<boolean>> {
  const { data, error } = await optIns()
    .select('user_id')
    .eq('user_id', userId)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) return { data: null, error };
  return { data: data.length > 0, error: null };
}

/** Turns suggestions on for the account; on already, as from another tab, is no error. */
export async function optIntoSuggestions(
  userId: string,
): Promise<{ error: unknown }> {
  const { error } = await optIns()
    .upsert({ user_id: userId }, { ignoreDuplicates: true })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  return { error };
}

/** Withdraws it; off already is no error either. */
export async function optOutOfSuggestions(
  userId: string,
): Promise<{ error: unknown }> {
  const { error } = await optIns()
    .delete()
    .eq('user_id', userId)
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  return { error };
}

/** Whether a photo may be sent from the collection, as `suggestion_blocker()` (0048) says; `take_suggestion()` stays the check. */
export async function readSuggestionPermission(
  categoryId: string,
): Promise<ReadResult<SuggestionPermission>> {
  const { data, error } = await supabase
    .rpc('suggestion_blocker', { cat_id: categoryId })
    .abortSignal(AbortSignal.timeout(TIMEOUT_MS));
  if (error) return { data: null, error };
  // The generated type leaves out that it may be null, which is its word for allowed.
  const blocker = data as SuggestionBlocker | null;
  return { data: blocker ?? 'allowed', error: null };
}
