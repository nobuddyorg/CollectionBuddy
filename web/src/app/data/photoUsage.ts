import type { ReadResult } from '../lib/pages';
import { supabase } from '../supabase';

/** What `tg_images_quota()` (0046) allows one owner. */
export const PHOTO_BYTES_PER_OWNER = 512 * 1024 * 1024;

export type PhotoUsage = { photoCount: number; usedBytes: number };

/** The signed-in user's own photographs and the bytes they take, counted as the quota counts them. */
export async function readPhotoUsage(): Promise<ReadResult<PhotoUsage>> {
  const { data, error } = await supabase.rpc('own_photo_usage').single();
  if (error) return { data: null, error };
  return {
    data: { photoCount: data.photo_count, usedBytes: data.used_bytes },
    error: null,
  };
}
