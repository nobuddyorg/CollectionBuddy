import { beforeEach, describe, expect, it, vi } from 'vitest';

import { downloadImageObject } from '../../data/images';
import { chosenPhoto, loadStoredPhoto } from './storedPhotos';

vi.mock('../../data/images', () => ({ downloadImageObject: vi.fn() }));

const COVER = { id: 'front', pathFull: 'u/1/front.webp' };
const BACK = { id: 'back', pathFull: 'u/1/back.webp' };

const downloads = (answer: { data: Blob | null; error: Error | null }) =>
  vi.mocked(downloadImageObject).mockResolvedValue(answer as never);

beforeEach(() => {
  vi.mocked(downloadImageObject).mockReset();
});

describe('chosenPhoto', () => {
  it('is the one picked, or the cover once that one is gone', () => {
    expect(chosenPhoto([COVER, BACK], 'back')).toBe(BACK);
    expect(chosenPhoto([COVER], 'back')).toBe(COVER);
  });
});

describe('loadStoredPhoto', () => {
  it('reads the bytes as a file of the stored type, without a telling name', async () => {
    downloads({
      data: new Blob(['webp'], { type: 'image/webp' }),
      error: null,
    });

    const file = await loadStoredPhoto('u/1/front.webp');

    expect(downloadImageObject).toHaveBeenCalledExactlyOnceWith(
      'u/1/front.webp',
    );
    expect(file.type).toBe('image/webp');
    expect(file.name).toBe('photo');
    expect(await file.text()).toBe('webp');
  });

  it('fails with what storage answered', async () => {
    const error = new Error('not found');
    downloads({ data: null, error });

    await expect(loadStoredPhoto('u/1/front.webp')).rejects.toBe(error);
  });
});
