import { beforeEach, describe, expect, it, vi } from 'vitest';

import { verifiedUserId } from '../../data/auth';
import { uploadImageObject } from '../../data/images';
import { compressPhoto } from '../../lib/imageCompression';
import { storePhotoPair } from './storePhoto';

vi.mock('../../data/auth', () => ({ verifiedUserId: vi.fn() }));

vi.mock('../../data/images', async (importActual) => ({
  ...(await importActual<typeof import('../../data/images')>()),
  uploadImageObject: vi.fn(),
}));

vi.mock('../../lib/imageCompression', () => ({ compressPhoto: vi.fn() }));

const picked = new File(['picked'], 'photo.jpg', { type: 'image/jpeg' });
const fullSize = new File(['the full size'], 'photo.jpg', {
  type: 'image/webp',
});
const thumbnail = new File(['small'], 'photo.jpg', { type: 'image/webp' });

const uploads = () => vi.mocked(uploadImageObject).mock.calls;

describe('storePhotoPair', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifiedUserId).mockResolvedValue('uid');
    vi.mocked(compressPhoto)
      .mockReset()
      .mockResolvedValueOnce(fullSize)
      .mockResolvedValueOnce(thumbnail);
    vi.mocked(uploadImageObject)
      .mockReset()
      .mockResolvedValue({ error: null } as never);
  });

  it('answers the row to insert, counting the full size’s bytes, and the thumbnail', async () => {
    const stored = await storePhotoPair('item-1', { file: picked });

    const [[pathFull, uploadedFull], [pathThumb, uploadedThumbnail]] =
      uploads();
    expect(uploadedFull).toBe(fullSize);
    expect(uploadedThumbnail).toBe(thumbnail);
    expect(pathFull).toMatch(/^uid\/item-1\/[0-9a-f-]{36}\.webp$/);
    expect(stored).toEqual({
      row: {
        item_id: 'item-1',
        path_full: pathFull,
        path_thumb: pathThumb,
        size_bytes: fullSize.size,
      },
      thumbnail,
    });
  });

  it('shrinks the thumbnail from the full size, not from the photo as picked', async () => {
    await storePhotoPair('item-1', { file: picked });

    expect(vi.mocked(compressPhoto).mock.calls).toEqual([
      [picked, { maxWidthOrHeight: 1000, encoding: 'opaque' }],
      [fullSize, { maxWidthOrHeight: 600, encoding: 'opaque' }],
    ]);
    expect(vi.mocked(compressPhoto).mock.calls[1][0]).toBe(fullSize);
  });

  it('rejects with the full size’s own upload error, and stores no thumbnail beside it', async () => {
    const refused = new Error('storage full');
    vi.mocked(uploadImageObject).mockResolvedValue({ error: refused } as never);

    await expect(storePhotoPair('item-1', { file: picked })).rejects.toBe(
      refused,
    );
    expect(uploads()).toHaveLength(1);
  });

  it('compresses and stores nothing without a verified session', async () => {
    vi.mocked(verifiedUserId).mockResolvedValue(null);

    await expect(storePhotoPair('item-1', { file: picked })).rejects.toThrow(
      'No user session',
    );
    expect(compressPhoto).not.toHaveBeenCalled();
    expect(uploads()).toEqual([]);
  });
});
