// @vitest-environment jsdom
import { useState } from 'react';
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useToast } from '../Toast/ToastProvider';
import { deleteItem, updateItem } from '../../data/items';
import { removeImageObjects } from '../../data/images';
import { geocodeOnce } from '../../data/photon';
import {
  clearPendingDeletes,
  useHiddenIds,
  withoutHidden,
} from './pendingDeletes';
import { useItemMutations } from './useItemMutations';
import { EMPTY_ITEM_FORM_VALUES } from '../ItemForm/types';
import {
  acceptConfirmation,
  commitDeferredDelete,
  ToastConfirmWrapper as wrapper,
} from '../providers.test-support';
import { item } from './item.test-support';
import type { ItemLite } from './types';

vi.mock('../../data/items', () => ({
  deleteItem: vi.fn(),
  updateItem: vi.fn(),
}));

vi.mock('../../data/photon', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/photon')>()),
  geocodeOnce: vi.fn(),
}));

vi.mock('../../data/images', () => ({
  removeImageObjects: vi.fn(),
  REMOVE_OBJECTS_BATCH_SIZE: 1000,
}));

type Collaborators = Omit<Parameters<typeof useItemMutations>[0], 'setItems'>;

// `items` is the harness's own state, shown the way useItems shows it: without what is hidden.
function useHarness({
  initial,
  ...collaborators
}: Collaborators & { initial: ItemLite[] }) {
  const [items, setItems] = useState<ItemLite[]>(initial);
  const mutations = useItemMutations({ setItems, ...collaborators });
  const shown = withoutHidden(items, useHiddenIds());
  return { items: shown, setItems, ...mutations };
}

function noopCollaborators(): Collaborators {
  return {
    captureItemImagePaths: vi.fn(),
    forgetItemImages: vi.fn(),
    reload: vi.fn(),
  };
}

// A real ConfirmProvider, not a mock: the index-capture-before-removal ordering lives past the confirmation's await.
describe('useItemMutations removeItem', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPendingDeletes();
    window.localStorage.setItem('lang', 'en');
  });

  it('names the entry in the confirmation and the success toast', async () => {
    const { result } = renderHook(
      () => useHarness({ initial: [item('a')], ...noopCollaborators() }),
      { wrapper },
    );

    act(() => {
      void result.current.removeItem('a');
    });

    expect(
      await screen.findByText(
        'Delete this entry? It and every one of its photographs will be permanently deleted.',
      ),
    ).toBeInTheDocument();

    await acceptConfirmation();

    expect(await screen.findByText('Entry deleted.')).toBeInTheDocument();
  });

  // Only a middle card tells restoring to "index 1 of 3" apart from pushing the snapshot onto the end.
  it('puts the deleted item back at its original index, not the end, when deleteItem fails', async () => {
    vi.mocked(deleteItem).mockResolvedValue({
      error: new Error('offline'),
    });
    const collaborators = {
      captureItemImagePaths: vi.fn().mockResolvedValue([]),
      forgetItemImages: vi.fn(),
      reload: vi.fn(),
    };
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    const { result } = renderHook(
      () =>
        useHarness({
          initial: [item('a'), item('b'), item('c')],
          ...collaborators,
        }),
      { wrapper },
    );

    act(() => {
      void result.current.removeItem('b');
    });
    await acceptConfirmation();
    await commitDeferredDelete();

    await screen.findByRole('alert');
    expect(result.current.items.map((entry) => entry.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not delete this entry. Please try again.',
    );
    // The row delete failed, so the restore shows what the database still has.
    expect(collaborators.captureItemImagePaths).toHaveBeenCalledWith('b');
    expect(removeImageObjects).not.toHaveBeenCalled();
    expect(collaborators.forgetItemImages).not.toHaveBeenCalled();
    expect(collaborators.reload).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith('delete item', expect.anything());
    consoleError.mockRestore();
  });

  // ItemCard's memo can keep a card's older onDeleteItem, so a captured removeItem must read the latest list.
  it('puts an entry back at its place in the latest list when an older removeItem deleted it', async () => {
    const { result } = renderHook(
      () =>
        useHarness({
          initial: [item('a'), item('b'), item('c')],
          ...noopCollaborators(),
        }),
      { wrapper },
    );
    const capturedRemoveItem = result.current.removeItem;

    act(() => {
      void result.current.removeItem('a');
    });
    await acceptConfirmation();
    act(() => {
      void capturedRemoveItem('b');
    });
    await acceptConfirmation();
    expect(result.current.items.map((entry) => entry.id)).toEqual(['c']);

    const undoButtons = await screen.findAllByRole('button', { name: 'Undo' });
    await userEvent.click(undoButtons[1]);

    expect(result.current.items.map((entry) => entry.id)).toEqual(['b', 'c']);
  });

  it('removes the photographs before the row, and restores the entry without deleting the row when that fails', async () => {
    vi.mocked(deleteItem).mockResolvedValue({ error: null });
    const capturedPaths = [{ path_full: 'b/a.webp', path_thumb: null }];
    const collaborators = {
      captureItemImagePaths: vi.fn().mockResolvedValue(capturedPaths),
      forgetItemImages: vi.fn(),
      reload: vi.fn().mockResolvedValue(undefined),
    };
    vi.mocked(removeImageObjects).mockResolvedValue({
      data: null,
      error: new Error('storage down'),
    } as never);
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    const { result } = renderHook(
      () =>
        useHarness({
          initial: [item('a'), item('b'), item('c')],
          ...collaborators,
        }),
      { wrapper },
    );

    act(() => {
      void result.current.removeItem('b');
    });
    await acceptConfirmation();
    await commitDeferredDelete();

    await screen.findByRole('alert');
    expect(result.current.items.map((entry) => entry.id)).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not delete this entry. Please try again.',
    );
    expect(removeImageObjects).toHaveBeenCalledWith(['b/a.webp']);
    expect(deleteItem).not.toHaveBeenCalled();
    expect(collaborators.forgetItemImages).not.toHaveBeenCalled();
    expect(collaborators.reload).not.toHaveBeenCalled();
    expect(consoleError).toHaveBeenCalledWith('delete item', expect.anything());
    consoleError.mockRestore();
  });

  it('deletes the row only after every photograph object is gone', async () => {
    vi.mocked(deleteItem).mockResolvedValue({ error: null });
    vi.mocked(removeImageObjects).mockResolvedValue({
      data: [],
      error: null,
    });
    const capturedPaths = [
      { path_full: 'b/a.webp', path_thumb: 'b/a.thumb.webp' },
      { path_full: 'b/c.webp', path_thumb: null },
    ];
    const collaborators = {
      captureItemImagePaths: vi.fn().mockResolvedValue(capturedPaths),
      forgetItemImages: vi.fn(),
      reload: vi.fn().mockResolvedValue(undefined),
    };

    const { result } = renderHook(
      () =>
        useHarness({
          initial: [item('a'), item('b'), item('c')],
          ...collaborators,
        }),
      { wrapper },
    );

    act(() => {
      void result.current.removeItem('b');
    });
    await acceptConfirmation();
    await commitDeferredDelete();

    await waitFor(() => expect(deleteItem).toHaveBeenCalledWith('b'));
    expect(result.current.items.map((entry) => entry.id)).toEqual(['a', 'c']);
    expect(removeImageObjects).toHaveBeenCalledWith([
      'b/a.webp',
      'b/a.thumb.webp',
      'b/c.webp',
    ]);
    const removeOrder =
      vi.mocked(removeImageObjects).mock.invocationCallOrder[0];
    const rowOrder = vi.mocked(deleteItem).mock.invocationCallOrder[0];
    expect(removeOrder).toBeLessThan(rowOrder);
    await waitFor(() =>
      expect(collaborators.forgetItemImages).toHaveBeenCalledWith('b'),
    );
    expect(collaborators.reload).toHaveBeenCalledWith({ silent: true });
  });
  // Sign-out waits on this commit; a refetch still running after it would go out signed out.
  it('counts the delete as committed only once its refetch has finished', async () => {
    vi.mocked(deleteItem).mockResolvedValue({ error: null });
    let finishReload = () => {};
    const collaborators = {
      captureItemImagePaths: vi.fn().mockResolvedValue([]),
      forgetItemImages: vi.fn(),
      reload: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishReload = resolve;
          }),
      ),
    };
    const { result } = renderHook(
      () => ({
        ...useHarness({ initial: [item('a')], ...collaborators }),
        toast: useToast(),
      }),
      { wrapper },
    );

    act(() => {
      void result.current.removeItem('a');
    });
    await acceptConfirmation();
    await screen.findByTestId('toast');
    const committed = vi.fn();
    act(() => {
      void result.current.toast.commitPending().then(committed);
    });

    await waitFor(() => expect(collaborators.reload).toHaveBeenCalled());
    expect(committed).not.toHaveBeenCalled();
    act(() => finishReload());
    await waitFor(() => expect(committed).toHaveBeenCalledTimes(1));
  });

  it('calls whichever reload function is current after a re-render, not a stale one', async () => {
    vi.mocked(deleteItem).mockResolvedValue({ error: null });
    const staleReload = vi.fn();
    const freshReload = vi.fn();
    const captureItemImagePaths = vi.fn().mockResolvedValue([]);
    const forgetItemImages = vi.fn();

    const { result, rerender } = renderHook(
      (props: { reload: Collaborators['reload'] }) =>
        useItemMutations({
          setItems: vi.fn(),
          reload: props.reload,
          captureItemImagePaths,
          forgetItemImages,
        }),
      { wrapper, initialProps: { reload: staleReload } },
    );

    rerender({ reload: freshReload });

    act(() => {
      void result.current.removeItem('a');
    });
    await acceptConfirmation();
    await commitDeferredDelete();

    await vi.waitFor(() =>
      expect(freshReload).toHaveBeenCalledWith({ silent: true }),
    );
    expect(staleReload).not.toHaveBeenCalled();
  });

  // A cancelled confirmation removes nothing, so there must be no read, no network call, no removal.
  it('removes nothing and calls deleteItem for nothing when the confirmation is declined', async () => {
    const collaborators = noopCollaborators();

    const { result } = renderHook(
      () => useHarness({ initial: [item('a'), item('b')], ...collaborators }),
      { wrapper },
    );

    act(() => {
      void result.current.removeItem('a');
    });
    await userEvent.click(await screen.findByTestId('confirm-cancel'));

    expect(result.current.items.map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(collaborators.captureItemImagePaths).not.toHaveBeenCalled();
    expect(deleteItem).not.toHaveBeenCalled();
  });

  // deleteItem() is deferred behind the undo window, so a stale reload can report the row as still there.
  it('keeps a just-deleted card out of the list even when a reload reports it before the deferred delete actually runs', async () => {
    const { result } = renderHook(
      () =>
        useHarness({
          initial: [item('a'), item('b')],
          ...noopCollaborators(),
          captureItemImagePaths: vi.fn().mockResolvedValue([]),
        }),
      { wrapper },
    );

    act(() => {
      void result.current.removeItem('a');
    });
    await acceptConfirmation();
    expect(result.current.items.map((entry) => entry.id)).toEqual(['b']);

    // Stands in for useItems' own load() overwriting `items` with a response that still has the row.
    act(() => {
      result.current.setItems([item('a'), item('b')]);
    });

    await waitFor(() =>
      expect(result.current.items.map((entry) => entry.id)).toEqual(['b']),
    );
  });

  // Undo pressed on another page or search must not put the entry among entries it does not belong to.
  it('adds nothing to a list that never held the entry when undo is pressed', async () => {
    vi.mocked(deleteItem).mockResolvedValue({ error: null });

    const { result } = renderHook(
      () =>
        useHarness({
          initial: [item('a')],
          ...noopCollaborators(),
          captureItemImagePaths: vi.fn().mockResolvedValue([]),
        }),
      { wrapper },
    );

    act(() => {
      void result.current.removeItem('missing');
    });
    await acceptConfirmation();

    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(result.current.items.map((entry) => entry.id)).toEqual(['a']);
  });
});

describe('useItemMutations saveEdit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPendingDeletes();
    window.localStorage.setItem('lang', 'en');
  });

  function renderHarness(initial: ItemLite[]) {
    return renderHook(
      () =>
        useHarness({
          initial,
          reload: vi.fn(),
          captureItemImagePaths: vi.fn().mockResolvedValue([]),
          forgetItemImages: vi.fn(),
        }),
      { wrapper },
    );
  }

  it('merges the row the server returns into the matching item and reports success', async () => {
    const updated = { ...item('b'), title: 'Updated title' };
    vi.mocked(updateItem).mockResolvedValue({
      data: updated,
      error: null,
    } as never);

    const { result } = renderHarness([item('a'), item('b'), item('c')]);

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.saveEdit('b', {
        ...EMPTY_ITEM_FORM_VALUES,
        title: 'Updated title',
      });
    });

    expect(ok).toBe(true);
    expect(result.current.items.map((entry) => entry.title)).toEqual([
      'Item a',
      'Updated title',
      'Item c',
    ]);
    await screen.findByText('Changes saved.');
  });

  // An entry saved before places were located gets its coordinates the next time it is edited.
  it('saves a place without coordinates with the ones looked up for it', async () => {
    vi.mocked(geocodeOnce).mockResolvedValue({ lat: 49.75, lng: 6.64 });
    vi.mocked(updateItem).mockResolvedValue({
      data: item('b'),
      error: null,
    } as never);
    const { result } = renderHarness([item('a'), item('b')]);

    await act(async () => {
      await result.current.saveEdit('b', {
        ...EMPTY_ITEM_FORM_VALUES,
        title: 'Item b',
        place: 'Trier',
      });
    });

    expect(geocodeOnce).toHaveBeenCalledWith('Trier', { lang: 'en' });
    expect(updateItem).toHaveBeenCalledWith('b', {
      ...EMPTY_ITEM_FORM_VALUES,
      title: 'Item b',
      place: 'Trier',
      place_lat: 49.75,
      place_lng: 6.64,
    });
  });

  it('leaves the list untouched and reports an error when the save fails', async () => {
    vi.mocked(updateItem).mockResolvedValue({
      data: null,
      error: new Error('offline'),
    } as never);
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    const { result } = renderHarness([item('a'), item('b')]);

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.saveEdit('b', EMPTY_ITEM_FORM_VALUES);
    });

    expect(ok).toBe(false);
    expect(result.current.items.map((entry) => entry.id)).toEqual(['a', 'b']);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save changes. Please try again.',
    );
    consoleError.mockRestore();
  });

  // Another try changes nothing, so the message has to say what would.
  it('names the text limit when an edit would pass it', async () => {
    vi.mocked(updateItem).mockResolvedValue({
      data: null,
      error: { code: 'PT507', message: 'text quota of 10 MiB reached' },
    } as never);
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    const { result } = renderHarness([item('a')]);

    await act(async () => {
      await result.current.saveEdit('a', EMPTY_ITEM_FORM_VALUES);
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'The limit of 10 MiB of text is reached. Shorten or delete entries to make room.',
    );
    consoleError.mockRestore();
  });

  it('reports an error when the save answers with no row and no error', async () => {
    vi.mocked(updateItem).mockResolvedValue({
      data: null,
      error: null,
    } as never);
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    const { result } = renderHarness([item('a')]);

    let ok: boolean | undefined;
    await act(async () => {
      ok = await result.current.saveEdit('a', EMPTY_ITEM_FORM_VALUES);
    });

    expect(ok).toBe(false);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not save changes. Please try again.',
    );
    expect(consoleError).toHaveBeenCalledWith('save item', null);
    expect(result.current.isSaving).toBe(false);
    consoleError.mockRestore();
  });

  it('does not overlap a save already in flight', async () => {
    let resolveUpdate: (value: unknown) => void = () => {};
    vi.mocked(updateItem).mockReturnValue(
      new Promise((resolve) => {
        resolveUpdate = resolve;
      }) as never,
    );

    const { result } = renderHarness([item('a')]);

    let first!: Promise<boolean>;
    let firstDone = false;
    // A plain act flushes saveEdit up to its first await, so the next call already sees isSaving: true.
    act(() => {
      first = result.current.saveEdit('a', EMPTY_ITEM_FORM_VALUES);
      void first.then(() => {
        firstDone = true;
      });
    });

    const second = await result.current.saveEdit('a', EMPTY_ITEM_FORM_VALUES);

    expect(second).toBe(false);
    expect(firstDone).toBe(false);

    await act(async () => {
      resolveUpdate({
        data: { id: 'a', title: 'Item a' },
        error: null,
      });
      await first;
    });
    expect(firstDone).toBe(true);
  });
});
