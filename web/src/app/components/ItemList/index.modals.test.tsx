// @vitest-environment jsdom
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createItemsInCategory } from '../../data/items';
import {
  defaultMutationsState,
  item,
  itemsState,
  renderList,
  resetHookMocks,
} from './index.test-support';
import type { useItems } from './useItems';
import type { useItemImages } from './useItemImages';
import type { useItemMutations } from './useItemMutations';

vi.mock('../../data/items', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../data/items')>()),
  createItemsInCategory: vi.fn(),
}));

// The three data hooks are tested on their own; mocked here to drive exactly what the grid paints.
const useItemsMock = vi.fn();
vi.mock('./useItems', () => ({
  useItems: (...args: unknown[]) =>
    useItemsMock(...args) as ReturnType<typeof useItems>,
}));

const useItemImagesMock = vi.fn();
vi.mock('./useItemImages', () => ({
  useItemImages: (...args: unknown[]) =>
    useItemImagesMock(...args) as ReturnType<typeof useItemImages>,
}));

const useItemMutationsMock = vi.fn();
vi.mock('./useItemMutations', () => ({
  useItemMutations: (...args: unknown[]) =>
    useItemMutationsMock(...args) as ReturnType<typeof useItemMutations>,
}));

beforeEach(() => {
  resetHookMocks({ useItemsMock, useItemImagesMock, useItemMutationsMock });
});

describe('ItemList create flow', () => {
  beforeEach(() => {
    vi.mocked(createItemsInCategory).mockReset();
    vi.mocked(createItemsInCategory).mockResolvedValue({
      data: null,
      error: null,
    } as never);
  });

  async function createEntry() {
    const user = userEvent.setup();
    renderList();
    await user.click(screen.getByTestId('new-entry'));
    await user.type(await screen.findByTestId('item-title'), 'Roman coin');
    await user.click(screen.getByRole('button', { name: 'Add' }));
  }

  it('reloads the current page when a new entry is created from page 1', async () => {
    const reload = vi.fn();
    const setPage = vi.fn();
    useItemsMock.mockReturnValue(
      itemsState({ items: [item('1')], total: 1, page: 1, reload, setPage }),
    );

    await createEntry();

    expect(createItemsInCategory).toHaveBeenCalledWith('cat-1', [
      expect.objectContaining({ title: 'Roman coin' }),
    ]);
    expect(reload).toHaveBeenCalled();
    expect(setPage).not.toHaveBeenCalled();
  });

  it('jumps back to page 1 when a new entry is created from a later page', async () => {
    const reload = vi.fn();
    const setPage = vi.fn();
    useItemsMock.mockReturnValue(
      itemsState({
        items: [item('1')],
        total: 20,
        page: 2,
        totalPages: 3,
        reload,
        setPage,
      }),
    );

    await createEntry();

    expect(setPage).toHaveBeenCalledWith(1);
    expect(reload).not.toHaveBeenCalled();
  });

  // A place typed by hand is looked up before the insert, so a create can take seconds.
  it('leaves a second form open, with what was typed in it, when the first create finishes late', async () => {
    let finishCreate = () => {};
    vi.mocked(createItemsInCategory).mockReturnValue(
      new Promise((resolve) => {
        finishCreate = () => resolve({ data: null, error: null });
      }) as never,
    );
    const reload = vi.fn();
    useItemsMock.mockReturnValue(itemsState({ reload }));
    const user = userEvent.setup();
    renderList();
    await user.click(screen.getByTestId('new-entry'));
    await user.type(await screen.findByTestId('item-title'), 'First');
    await user.click(screen.getByRole('button', { name: 'Add' }));
    await user.click(screen.getByTestId('dialog-close'));
    await user.click(await screen.findByTestId('confirm-accept'));

    await user.click(screen.getByTestId('new-entry'));
    await user.type(await screen.findByTestId('item-title'), 'Second');
    await act(async () => finishCreate());

    expect(reload).toHaveBeenCalledOnce();
    expect(screen.getByTestId('item-title')).toHaveValue('Second');
  });
});

describe('ItemList map modal', () => {
  beforeEach(() => {
    useItemsMock.mockReturnValue(itemsState({ items: [item('1')], total: 1 }));
  });

  it('opens the map from the toolbar button', async () => {
    const user = userEvent.setup();
    renderList();

    await user.click(screen.getByTestId('open-map'));

    expect(
      await screen.findByRole('dialog', { name: 'Map of Collectibles' }),
    ).toBeVisible();
  });
});

describe('ItemList edit flow', () => {
  beforeEach(() => {
    useItemsMock.mockReturnValue(itemsState({ items: [item('1')], total: 1 }));
  });

  it('closes the edit modal once the save succeeds', async () => {
    const saveEdit = vi.fn().mockResolvedValue(true);
    useItemMutationsMock.mockReturnValue({
      ...defaultMutationsState(),
      saveEdit,
    });

    const user = userEvent.setup();
    renderList();
    await user.click(screen.getByTestId('edit-entry'));
    const title = await screen.findByTestId('item-title');
    expect(title).toHaveValue('Item 1');
    await user.clear(title);
    await user.type(title, 'Updated title');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(saveEdit).toHaveBeenCalledWith(
      '1',
      expect.objectContaining({ title: 'Updated title' }),
    );
    await vi.waitFor(() => {
      expect(screen.queryByTestId('item-title')).not.toBeInTheDocument();
    });
  });

  it('leaves the form of another entry open when a slow save finishes', async () => {
    let finishSave = () => {};
    const saveEdit = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          finishSave = () => resolve(true);
        }),
    );
    useItemMutationsMock.mockReturnValue({
      ...defaultMutationsState(),
      saveEdit,
    });
    useItemsMock.mockReturnValue(
      itemsState({ items: [item('1'), item('2')], total: 2 }),
    );
    const user = userEvent.setup();
    renderList();
    const [first, second] = screen.getAllByTestId('item-card');
    await user.click(within(first).getByTestId('edit-entry'));
    await user.type(await screen.findByTestId('item-title'), ' saved');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await user.click(screen.getByTestId('dialog-close'));
    await user.click(await screen.findByTestId('confirm-accept'));

    await user.click(within(second).getByTestId('edit-entry'));
    await user.type(await screen.findByTestId('item-title'), ' typed');
    await act(async () => finishSave());

    expect(screen.getByTestId('item-title')).toHaveValue('Item 2 typed');
  });

  it('keeps the edit modal open when the save fails', async () => {
    const saveEdit = vi.fn().mockResolvedValue(false);
    useItemMutationsMock.mockReturnValue({
      ...defaultMutationsState(),
      saveEdit,
    });

    const user = userEvent.setup();
    renderList();
    await user.click(screen.getByTestId('edit-entry'));
    await screen.findByTestId('item-title');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(saveEdit).toHaveBeenCalled();
    expect(screen.getByTestId('item-title')).toBeInTheDocument();
  });
});
