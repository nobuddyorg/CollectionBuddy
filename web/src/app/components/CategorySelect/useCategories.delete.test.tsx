// @vitest-environment jsdom
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createCategory as createCategoryRow,
  deleteCategory as deleteCategoryRow,
} from '../../data/categories';
import {
  CATEGORY_ONE,
  CATEGORY_TWO,
  commitDeferredDelete,
  installDeleteMocks,
  listCategoriesReturns,
  renderLoadedCategories,
} from './useCategories.test-support';

vi.mock('../../data/categories', () => ({
  listCategories: vi.fn(),
  createCategory: vi.fn(),
  deleteCategory: vi.fn(),
  renameCategory: vi.fn(),
  listItemIdsForCategory: vi.fn(),
  listItemIdsLinkedElsewhere: vi.fn(),
}));

// Two paths per removal, so IMAGE_ROWS' three paths span two batches.
vi.mock('../../data/images', () => ({
  listImagePathsForCategory: vi.fn(),
  removeImageObjects: vi.fn(),
  REMOVE_OBJECTS_BATCH_SIZE: 2,
}));

describe('useCategories deleteCategory', () => {
  beforeEach(installDeleteMocks);

  it('does nothing for an empty id', async () => {
    const { result } = await renderLoadedCategories();

    act(() => {
      result.current.deleteCategory('');
    });

    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
    expect(result.current.categories).toEqual([CATEGORY_ONE]);
  });

  it('does nothing for a category that is no longer in the list', async () => {
    const { result } = await renderLoadedCategories();

    act(() => {
      result.current.deleteCategory('cat-nope');
    });

    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
    expect(result.current.categories).toEqual([CATEGORY_ONE]);
  });

  it('ignores a second delete of a different category while one is still deferred', async () => {
    listCategoriesReturns([CATEGORY_ONE, CATEGORY_TWO]);
    let release: (() => void) | undefined;
    vi.mocked(deleteCategoryRow).mockReturnValue(
      new Promise((resolve) => {
        release = () => resolve({ error: null });
      }) as never,
    );
    const { result } = await renderLoadedCategories();

    act(() => {
      result.current.deleteCategory('cat-1');
    });
    await commitDeferredDelete();
    await waitFor(() => expect(result.current.isDeleting).toBe(true));

    act(() => {
      result.current.deleteCategory('cat-2');
    });

    expect(result.current.categories).toEqual([CATEGORY_TWO]);
    expect(deleteCategoryRow).toHaveBeenCalledTimes(1);
    await act(async () => {
      release?.();
    });
  });

  // onLeave shares this path but does not always pass onRestore; undo must not crash without it.
  it('tolerates an undo when options carry no onRestore callback', async () => {
    const { result } = await renderLoadedCategories();

    act(() => {
      result.current.deleteCategory('cat-1', {});
    });

    await screen.findByTestId('toast');
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(result.current.categories).toEqual([CATEGORY_ONE]);
    expect(deleteCategoryRow).not.toHaveBeenCalled();
  });

  it('calls options.onRestore once an undo restores the category', async () => {
    const onRestore = vi.fn();
    const { result } = await renderLoadedCategories();

    act(() => {
      result.current.deleteCategory('cat-1', { onRestore });
    });

    await screen.findByTestId('toast');
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(onRestore).toHaveBeenCalledTimes(1);
    expect(result.current.categories).toEqual([CATEGORY_ONE]);
  });

  it('clears isDeleting once a delete settles, letting the next one proceed', async () => {
    vi.mocked(deleteCategoryRow).mockResolvedValue({ error: null } as never);
    const { result } = await renderLoadedCategories();

    act(() => {
      result.current.deleteCategory('cat-1');
    });
    await commitDeferredDelete();
    await waitFor(() => expect(result.current.isDeleting).toBe(false));

    listCategoriesReturns([CATEGORY_TWO]);
    await act(async () => {
      await result.current.reload();
    });

    act(() => {
      result.current.deleteCategory('cat-2');
    });
    await commitDeferredDelete();

    await waitFor(() =>
      expect(deleteCategoryRow).toHaveBeenCalledWith('cat-2'),
    );
  });

  // Until the window closes the row is still there, so every listing still carries it.
  it('keeps a collection hidden when another is created inside its undo window', async () => {
    const { result } = await renderLoadedCategories();
    act(() => {
      result.current.deleteCategory('cat-1');
    });

    listCategoriesReturns([CATEGORY_ONE, CATEGORY_TWO]);
    vi.mocked(createCategoryRow).mockResolvedValue({
      data: CATEGORY_TWO,
      error: null,
    } as never);
    await act(async () => {
      await result.current.createCategory('Cat 2');
    });
    expect(result.current.categories).toEqual([CATEGORY_TWO]);

    // Undone, it is an ordinary collection again: the next listing shows it.
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await act(async () => {
      expect(await result.current.reload()).toEqual([
        CATEGORY_ONE,
        CATEGORY_TWO,
      ]);
    });
    expect(result.current.categories).toEqual([CATEGORY_ONE, CATEGORY_TWO]);
  });

  it("keeps a collection hidden when an earlier one's delete commits inside its undo window", async () => {
    listCategoriesReturns([CATEGORY_ONE, CATEGORY_TWO]);
    vi.mocked(deleteCategoryRow).mockResolvedValue({ error: null } as never);
    const { result } = await renderLoadedCategories();
    act(() => {
      result.current.deleteCategory('cat-1');
    });
    act(() => {
      result.current.deleteCategory('cat-2');
    });

    // cat-1's own listing, after its delete, still holds cat-2.
    listCategoriesReturns([CATEGORY_TWO]);
    const [firstToast] = await screen.findAllByTestId('toast');
    await userEvent.click(
      within(firstToast).getByRole('button', { name: 'Close' }),
    );

    await waitFor(() =>
      expect(deleteCategoryRow).toHaveBeenCalledWith('cat-1'),
    );
    await waitFor(() => expect(result.current.isDeleting).toBe(false));
    expect(result.current.categories).toEqual([]);
    expect(deleteCategoryRow).toHaveBeenCalledTimes(1);
  });

  // The id is forgotten once the row is gone, so nothing listed later is hidden by it.
  it('lists whatever the database has once the delete is committed', async () => {
    vi.mocked(deleteCategoryRow).mockResolvedValue({ error: null } as never);
    const { result } = await renderLoadedCategories();
    act(() => {
      result.current.deleteCategory('cat-1');
    });
    await commitDeferredDelete();

    await waitFor(() =>
      expect(result.current.categories).toEqual([CATEGORY_ONE]),
    );
  });
});
