// @vitest-environment jsdom
import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createSignedUrls, listImagesForItems } from '../../data/images';
import {
  entry,
  installDefaultImageMocks,
  renderItemImages,
  row,
  withOnePhotograph,
} from './useItemImages.test-support';

vi.mock('../../data/auth', () => ({ verifiedUserId: vi.fn() }));

vi.mock('../../data/images', async () => {
  const actual =
    await vi.importActual<typeof import('../../data/images')>(
      '../../data/images',
    );
  return {
    ...actual,
    createImageRow: vi.fn(),
    createSignedUrls: vi.fn(),
    deleteImageRow: vi.fn(),
    listImagesForItems: vi.fn(),
    removeImageObjects: vi.fn(),
    uploadImageObject: vi.fn(),
  };
});

describe('useItemImages', () => {
  beforeEach(installDefaultImageMocks);

  describe('signAllFor', () => {
    it('signs the photographs past the plates and shows them signed', async () => {
      vi.mocked(listImagesForItems).mockResolvedValue({
        data: Array.from({ length: 6 }, (_, i) => row(`img-${i}`, 'item-1')),
        error: null,
      });
      const { result } = renderItemImages();
      await act(async () => {
        await result.current.refreshAllImages(['item-1']);
      });
      expect(result.current.images['item-1'][5].urlFull).toBeUndefined();

      await act(async () => {
        await result.current.signAllFor('item-1');
      });

      expect(vi.mocked(createSignedUrls).mock.calls.at(-1)?.[0]).toEqual([
        'uid/item-1/img-5.webp',
      ]);
      expect(result.current.images['item-1'][5]).toEqual(
        entry('img-5', 'item-1'),
      );
    });

    it('asks for nothing when every photograph is already signed', async () => {
      vi.mocked(listImagesForItems).mockResolvedValue({
        data: [row('img-1', 'item-1')],
        error: null,
      });
      const { result } = renderItemImages();
      await act(async () => {
        await result.current.refreshAllImages(['item-1']);
      });
      vi.mocked(createSignedUrls).mockClear();

      await act(async () => {
        await result.current.signAllFor('item-1');
      });

      expect(createSignedUrls).not.toHaveBeenCalled();
    });

    it('asks for nothing for an item it has no photographs of', async () => {
      const { result } = renderItemImages();

      await act(async () => {
        await result.current.signAllFor('item-unknown');
      });

      expect(createSignedUrls).not.toHaveBeenCalled();
    });
  });

  // Supabase signs for an hour, so a tab left open longer would turn every thumbnail into a broken image.
  describe('keeping signatures fresh', () => {
    // Installed before the hook mounts, so the interval it registers is one this test can advance.
    async function withOnePhotographAndFakeTimers() {
      vi.useFakeTimers();
      return withOnePhotograph();
    }

    it('re-signs what is on screen once the signatures are near expiry', async () => {
      const { result } = await withOnePhotographAndFakeTimers();
      try {
        vi.mocked(listImagesForItems).mockClear();
        vi.setSystemTime(Date.now() + 56 * 60_000);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });

        expect(listImagesForItems).toHaveBeenCalledWith(['item-1']);
        expect(result.current.images['item-1']).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('leaves signatures that are still good alone', async () => {
      await withOnePhotographAndFakeTimers();
      try {
        vi.mocked(listImagesForItems).mockClear();
        await act(async () => {
          await vi.advanceTimersByTimeAsync(5 * 60_000);
        });

        expect(listImagesForItems).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('re-signs when a backgrounded tab is looked at again', async () => {
      const { result } = await withOnePhotographAndFakeTimers();
      try {
        vi.mocked(listImagesForItems).mockClear();
        vi.setSystemTime(Date.now() + 56 * 60_000);
        await act(async () => {
          document.dispatchEvent(new Event('visibilitychange'));
          await vi.advanceTimersByTimeAsync(0);
        });

        expect(listImagesForItems).toHaveBeenCalledWith(['item-1']);
        expect(result.current.images['item-1']).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    it('signs nothing while the tab is hidden, and at once when it is looked at again', async () => {
      await withOnePhotographAndFakeTimers();
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
      try {
        vi.mocked(listImagesForItems).mockClear();
        await act(async () => {
          document.dispatchEvent(new Event('visibilitychange'));
          await vi.advanceTimersByTimeAsync(8 * 3600_000);
        });
        expect(listImagesForItems).not.toHaveBeenCalled();

        hidden.mockReturnValue(false);
        await act(async () => {
          document.dispatchEvent(new Event('visibilitychange'));
          await vi.advanceTimersByTimeAsync(0);
        });
        expect(listImagesForItems).toHaveBeenCalledExactlyOnceWith(['item-1']);
      } finally {
        hidden.mockRestore();
        vi.useRealTimers();
      }
    });

    it('re-signs only the page on screen, not the ones left', async () => {
      const { result } = await withOnePhotographAndFakeTimers();
      try {
        await act(async () => {
          await result.current.showImages(['item-2'], [row('img-2', 'item-2')]);
        });
        vi.mocked(listImagesForItems).mockClear();
        vi.setSystemTime(Date.now() + 56 * 60_000);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });

        expect(listImagesForItems).toHaveBeenCalledExactlyOnceWith(['item-2']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('does nothing once every tracked item has been forgotten', async () => {
      const { result } = await withOnePhotographAndFakeTimers();
      try {
        act(() => result.current.forgetItemImages('item-1'));
        expect(result.current.images['item-1']).toBeUndefined();

        vi.mocked(listImagesForItems).mockClear();
        vi.setSystemTime(Date.now() + 56 * 60_000);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });

        expect(listImagesForItems).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('does nothing before anything has been signed at all', async () => {
      vi.useFakeTimers();
      try {
        renderItemImages();
        vi.mocked(listImagesForItems).mockClear();
        await act(async () => {
          await vi.advanceTimersByTimeAsync(2 * 3600_000);
        });

        expect(listImagesForItems).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('refreshes right at the margin boundary, not only once past it', async () => {
      const { result } = await withOnePhotographAndFakeTimers();
      try {
        vi.mocked(listImagesForItems).mockClear();
        // Advanced, not jumped: the 55th tick lands at exactly the TTL (60m) minus the margin (5m).
        await act(async () => {
          await vi.advanceTimersByTimeAsync(55 * 60_000);
        });

        expect(listImagesForItems).toHaveBeenCalledWith(['item-1']);
        expect(result.current.images['item-1']).toHaveLength(1);
      } finally {
        vi.useRealTimers();
      }
    });

    // Re-showing a page from the cache must not postpone the re-sign its older signatures need.
    it('re-signs a page on its own signatures clock, however recently another page was shown', async () => {
      const { result } = await withOnePhotographAndFakeTimers();
      try {
        const signedAt = Date.now();
        vi.setSystemTime(signedAt + 50 * 60_000);
        await act(async () => {
          await result.current.showImages(['item-2'], [row('img-2', 'item-2')]);
        });
        vi.setSystemTime(signedAt + 52 * 60_000);
        await act(async () => {
          await result.current.showImages(['item-1'], [row('img-1', 'item-1')]);
        });
        vi.mocked(listImagesForItems).mockClear();

        vi.setSystemTime(signedAt + 55 * 60_000 - 60_000);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });

        expect(listImagesForItems).toHaveBeenCalledExactlyOnceWith(['item-1']);
      } finally {
        vi.useRealTimers();
      }
    });

    it('keeps the photographs through a failed re-sign and tries again a minute later', async () => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      const { result } = await withOnePhotographAndFakeTimers();
      try {
        const before = result.current.images['item-1'];
        vi.mocked(createSignedUrls).mockResolvedValueOnce({
          data: null,
          error: new Error('offline'),
        } as never);
        vi.setSystemTime(Date.now() + 56 * 60_000);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });
        expect(result.current.images['item-1']).toEqual(before);

        vi.mocked(listImagesForItems).mockClear();
        vi.mocked(createSignedUrls).mockClear();
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });

        expect(listImagesForItems).toHaveBeenCalledWith(['item-1']);
        expect(createSignedUrls).toHaveBeenCalledWith([
          'uid/item-1/img-1.webp',
        ]);
      } finally {
        consoleError.mockRestore();
        vi.useRealTimers();
      }
    });

    it('keeps the photographs when the re-listing fails, and tries again a minute later', async () => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      const { result } = await withOnePhotographAndFakeTimers();
      try {
        const before = result.current.images['item-1'];
        vi.mocked(listImagesForItems).mockResolvedValueOnce({
          data: null,
          error: new Error('offline'),
        });
        vi.setSystemTime(Date.now() + 56 * 60_000);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });
        expect(result.current.images['item-1']).toBe(before);
        expect(result.current.loadingItems.size).toBe(0);

        vi.mocked(listImagesForItems).mockClear();
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });

        expect(listImagesForItems).toHaveBeenCalledWith(['item-1']);
      } finally {
        consoleError.mockRestore();
        vi.useRealTimers();
      }
    });

    it('stays quiet once a re-sign has succeeded', async () => {
      await withOnePhotographAndFakeTimers();
      try {
        vi.setSystemTime(Date.now() + 56 * 60_000);
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });
        vi.mocked(listImagesForItems).mockClear();

        await act(async () => {
          await vi.advanceTimersByTimeAsync(5 * 60_000);
        });

        expect(listImagesForItems).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });

    it('stops refreshing and stops listening for visibility changes once unmounted', async () => {
      const { unmount } = await withOnePhotographAndFakeTimers();
      try {
        unmount();

        vi.mocked(listImagesForItems).mockClear();
        vi.setSystemTime(Date.now() + 56 * 60_000);
        await act(async () => {
          document.dispatchEvent(new Event('visibilitychange'));
          await vi.advanceTimersByTimeAsync(60_000);
        });

        expect(listImagesForItems).not.toHaveBeenCalled();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
