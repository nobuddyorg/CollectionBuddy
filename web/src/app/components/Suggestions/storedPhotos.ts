import { downloadImageObject } from '../../data/images';
import type { StoredPhoto } from './types';

/** The photo picked by id, or the cover once that one is gone. */
export const chosenPhoto = (
  photos: StoredPhoto[],
  chosenId: string | undefined,
): StoredPhoto => photos.find(({ id }) => id === chosenId) ?? photos[0];

/** A stored photo's bytes, for this device to compare or reduce and send. */
export async function loadStoredPhoto(path: string): Promise<File> {
  const { data, error } = await downloadImageObject(path);
  if (error) throw error;
  return new File([data], 'photo', { type: data.type });
}
