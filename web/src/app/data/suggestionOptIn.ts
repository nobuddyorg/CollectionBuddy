import type { ReadResult } from '../lib/pages';
import { supabase } from '../supabase';

/** Why no photo of the collection may be sent: the person's own switch, its owner's, or no right to add entries there. */
type CollectionBlocker = 'off' | 'owner_off' | 'no_access';

/** Why one stored photo may not be sent: the switch of whoever added it, or that it is no longer there. */
type PhotoBlocker = 'adder_off' | 'no_photo';

export type SuggestionBlocker = CollectionBlocker | PhotoBlocker;

export type SuggestionPermission = 'allowed' | SuggestionBlocker;

export type PermissionQuestion = {
  categoryId: string;
  /** The stored photo to send; unset for one not stored yet, which the person asking adds. */
  photoId?: string;
};

// The switch and asking the model wait for these, so one that stalls must not hold them up for the client's own two minutes.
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

/** Whether the photo may be sent from the collection, as Postgres says (0048, 0050); `take_suggestion()` checks all but who added it, which it cannot see. */
export async function readSuggestionPermission({
  categoryId,
  photoId,
}: PermissionQuestion): Promise<ReadResult<SuggestionPermission>> {
  const asked =
    photoId === undefined
      ? supabase.rpc('suggestion_blocker', { cat_id: categoryId })
      : supabase.rpc('photo_suggestion_blocker', {
          cat_id: categoryId,
          image_id: photoId,
        });
  const { data, error } = await asked.abortSignal(
    AbortSignal.timeout(TIMEOUT_MS),
  );
  if (error) return { data: null, error };
  // The generated type leaves out that it may be null, which is its word for allowed.
  const blocker = data as SuggestionBlocker | null;
  return { data: blocker ?? 'allowed', error: null };
}
