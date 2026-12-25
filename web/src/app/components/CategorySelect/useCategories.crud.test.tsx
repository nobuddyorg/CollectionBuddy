// @vitest-environment jsdom
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createCategory,
  listCategories,
  renameCategory,
  setCategoryPairLayout,
} from '../../data/categories';
import { useCategories } from './useCategories';
import {
  listCategoriesReturns,
  renderLoadedCategories,
  wrapper,
} from './useCategories.test-support';

vi.mock('../../data/categories', () => ({
  listCategories: vi.fn(),
  createCategory: vi.fn(),
  deleteCategory: vi.fn(),
  renameCategory: vi.fn(),
  setCategoryPairLayout: vi.fn(),
  listItemIdsForCategory: vi.fn(),
  listItemIdsLinkedElsewhere: vi.fn(),
}));

vi.mock('../../data/images', () => ({
  listImagePathsForCategory: vi.fn(),
  removeImageObjects: vi.fn(),
  REMOVE_OBJECTS_BATCH_SIZE: 1000,
}));

const COINS = {
  id: 'cat-1',
  name: 'Coins',
  user_id: 'owner-1',
  pair_layout: 'square' as const,
};
const STAMPS = {
  id: 'cat-2',
  name: 'Stamps',
  user_id: 'owner-1',
  pair_layout: 'square' as const,
};

describe('useCategories', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem('lang', 'en');
    listCategoriesReturns([COINS, STAMPS]);
  });

  describe('reload', () => {
    it('holds the loading state until the listing lands', async () => {
      const { result } = renderHook(() => useCategories(), { wrapper });
      expect(result.current.isLoading).toBe(true);

      await act(async () => {
        await result.current.reload();
      });

      expect(result.current.isLoading).toBe(false);
      expect(result.current.categories).toEqual([COINS, STAMPS]);
    });

    it('falls back to an empty list when the server returns no rows', async () => {
      vi.mocked(listCategories).mockResolvedValue({
        data: null,
        error: null,
      } as never);

      const { result } = renderHook(() => useCategories(), { wrapper });
      await act(async () => {
        await expect(result.current.reload()).resolves.toEqual([]);
      });

      expect(result.current.categories).toEqual([]);
    });

    it('reports a failed listing and leaves the strip empty', async () => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      vi.mocked(listCategories).mockResolvedValue({
        data: null,
        error: new Error('rls'),
      } as never);

      const { result } = renderHook(() => useCategories(), { wrapper });
      await act(async () => {
        await expect(result.current.reload()).resolves.toEqual([]);
      });

      // Only spoken: the page's own message stands in the collections' place.
      expect(
        screen.getByText(/^Could not load collections/),
      ).toBeInTheDocument();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(result.current.categories).toEqual([]);
      expect(result.current.isLoading).toBe(false);
      consoleError.mockRestore();
    });

    it('shows a failed refresh as a toast, as the collections on screen say nothing of it', async () => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      vi.mocked(listCategories)
        .mockResolvedValueOnce({ data: [COINS], error: null } as never)
        .mockResolvedValueOnce({
          data: null,
          error: new Error('rls'),
        } as never);

      const { result } = renderHook(() => useCategories(), { wrapper });
      await act(async () => {
        await result.current.reload();
      });
      await act(async () => {
        await result.current.reload();
      });

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Could not load collections',
      );
      expect(result.current.categories).toEqual([COINS]);
      consoleError.mockRestore();
    });

    // Every auth event reloads, with no guarantee the answers come back in order.
    it('lets a newer listing win over one that resolves later', async () => {
      let releaseFirst: (value: unknown) => void = () => {};
      vi.mocked(listCategories)
        .mockReturnValueOnce(
          new Promise((resolve) => {
            releaseFirst = resolve;
          }) as never,
        )
        .mockResolvedValue({ data: [STAMPS], error: null } as never);

      const { result } = renderHook(() => useCategories(), { wrapper });
      act(() => {
        void result.current.reload();
      });
      await act(async () => {
        await result.current.reload();
      });
      await act(async () => {
        releaseFirst({ data: [COINS], error: null });
      });

      expect(result.current.categories).toEqual([STAMPS]);
    });

    it('logs but does not toast a superseded request that errors', async () => {
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {});
      let releaseFirst: (value: unknown) => void = () => {};
      vi.mocked(listCategories)
        .mockReturnValueOnce(
          new Promise((resolve) => {
            releaseFirst = resolve;
          }) as never,
        )
        .mockResolvedValueOnce({ data: [STAMPS], error: null } as never);

      const { result } = renderHook(() => useCategories(), { wrapper });
      act(() => {
        void result.current.reload();
      });
      await act(async () => {
        await result.current.reload();
      });
      await act(async () => {
        releaseFirst({ data: null, error: new Error('stale') });
      });

      expect(consoleError).toHaveBeenCalledWith(expect.any(Error));
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      expect(result.current.categories).toEqual([STAMPS]);
      consoleError.mockRestore();
    });
  });

  describe('createCategory', () => {
    it('creates the category and reloads the strip', async () => {
      vi.mocked(createCategory).mockResolvedValue({
        data: {
          id: 'cat-3',
          name: 'Cameras',
          user_id: 'owner-1',
          pair_layout: 'square' as const,
        },
        error: null,
      } as never);
      const { result } = await renderLoadedCategories();

      let created: unknown;
      await act(async () => {
        created = await result.current.createCategory('Cameras');
      });

      expect(created).toMatchObject({ id: 'cat-3' });
      expect(listCategories).toHaveBeenCalledTimes(2);
      expect(result.current.isCreating).toBe(false);
    });

    it('refuses an empty name without asking the database', async () => {
      const { result } = await renderLoadedCategories();

      await act(async () => {
        await expect(result.current.createCategory('')).resolves.toBeNull();
      });

      expect(createCategory).not.toHaveBeenCalled();
    });

    it('reports a failed create and hands back nothing', async () => {
      vi.mocked(createCategory).mockResolvedValue({
        data: null,
        error: new Error('duplicate'),
      } as never);
      const { result } = await renderLoadedCategories();

      await act(async () => {
        await expect(
          result.current.createCategory('Coins'),
        ).resolves.toBeNull();
      });

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Could not create collection. Please try again.',
      );
      expect(result.current.isCreating).toBe(false);
    });

    it('says the collection limit is reached when the database refuses it for its quota', async () => {
      vi.mocked(createCategory).mockResolvedValue({
        data: null,
        error: { code: 'PT507', message: 'category quota of 1000 reached' },
      } as never);
      const { result } = await renderLoadedCategories();

      await act(async () => {
        await expect(
          result.current.createCategory('Coins'),
        ).resolves.toBeNull();
      });

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'You have reached the limit of 1,000 collections.',
      );
    });
  });

  describe('renameCategory', () => {
    // The trigger normalises the name, so the strip shows the row the database answered with.
    it('keeps the name the database returned, not the one sent', async () => {
      vi.mocked(renameCategory).mockResolvedValue({
        data: {
          id: 'cat-1',
          name: 'Coins & Medals',
          user_id: 'owner-1',
          pair_layout: 'square' as const,
        },
        error: null,
      } as never);
      const { result } = await renderLoadedCategories();

      await act(async () => {
        await result.current.renameCategory('cat-1', '  coins & medals  ');
      });

      expect(renameCategory).toHaveBeenCalledWith('cat-1', 'coins & medals');
      expect(result.current.categories[0]?.name).toBe('Coins & Medals');
      expect(await screen.findByTestId('toast')).toBeVisible();
    });

    it('refuses a blank new name without asking the database', async () => {
      const { result } = await renderLoadedCategories();

      await act(async () => {
        await result.current.renameCategory('cat-1', '   ');
      });

      expect(renameCategory).not.toHaveBeenCalled();
    });

    it('reports a failed rename and leaves the old name in place', async () => {
      vi.mocked(renameCategory).mockResolvedValue({
        data: null,
        error: new Error('rls'),
      } as never);
      const { result } = await renderLoadedCategories();

      await act(async () => {
        await result.current.renameCategory('cat-1', 'Münzen');
      });

      expect(await screen.findByRole('alert')).toBeVisible();
      expect(result.current.categories[0]?.name).toBe('Coins');
    });

    it('leaves the strip alone when the rename answers with no row', async () => {
      vi.mocked(renameCategory).mockResolvedValue({
        data: null,
        error: null,
      } as never);
      const { result } = await renderLoadedCategories();

      await act(async () => {
        await result.current.renameCategory('cat-1', 'Münzen');
      });

      expect(result.current.categories).toEqual([COINS, STAMPS]);
      expect(await screen.findByTestId('toast')).toHaveTextContent(
        'Collection renamed.',
      );
    });
  });

  describe('changePairLayout', () => {
    it('keeps the layout the database returned, for that category alone', async () => {
      vi.mocked(setCategoryPairLayout).mockResolvedValue({
        data: { ...COINS, pair_layout: 'whole' },
        error: null,
      } as never);
      const { result } = await renderLoadedCategories();

      await act(async () => {
        await result.current.changePairLayout('cat-1', 'whole');
      });

      expect(setCategoryPairLayout).toHaveBeenCalledWith('cat-1', 'whole');
      expect(result.current.categories).toEqual([
        { ...COINS, pair_layout: 'whole' },
        STAMPS,
      ]);
      expect(result.current.isSavingPairLayout).toBe(false);
    });

    it('reports a failed change and leaves the old layout in place', async () => {
      vi.mocked(setCategoryPairLayout).mockResolvedValue({
        data: null,
        error: new Error('rls'),
      } as never);
      const { result } = await renderLoadedCategories();

      await act(async () => {
        await result.current.changePairLayout('cat-1', 'whole');
      });

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Could not change how photos are shown.',
      );
      expect(result.current.categories).toEqual([COINS, STAMPS]);
      expect(result.current.isSavingPairLayout).toBe(false);
    });
  });

  describe('optimisticRemove', () => {
    it('hides the category and puts it back at its own position', async () => {
      const { result } = await renderLoadedCategories();

      let restore: (() => void) | null = null;
      act(() => {
        restore = result.current.optimisticRemove('cat-1');
      });
      expect(result.current.categories).toEqual([STAMPS]);

      act(() => restore?.());
      await waitFor(() =>
        expect(result.current.categories).toEqual([COINS, STAMPS]),
      );
    });

    it('answers with nothing for a category that is already gone', async () => {
      const { result } = await renderLoadedCategories();

      act(() => {
        expect(result.current.optimisticRemove('cat-nope')).toBeNull();
      });

      expect(result.current.categories).toEqual([COINS, STAMPS]);
    });
  });
});
