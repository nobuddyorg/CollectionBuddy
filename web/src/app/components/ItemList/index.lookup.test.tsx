// @vitest-environment jsdom
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createItemsInCategory } from '../../data/items';
import type { PhotoUpload } from '../../data/photoType';
import type { OpenEntry } from '../Lookup/LookupResults';
import { LOOKUP_STORAGE_KEY } from '../Lookup/useLookupPreference';
import {
  defaultImagesState,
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

// jsdom decodes no image, so every photo reads as sharp.
vi.mock('../../lib/photoSharpness', () => ({
  assessSharpness: vi.fn(async () => 'sharp'),
}));

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });
const target: OpenEntry = { categoryId: 'coins', title: 'Sixpence' };

// The dialog stands in for itself: its own tests cover it; here only what it hands back matters.
const loadLookupDialog = vi.hoisted(() => vi.fn());
vi.mock('../Lookup/loadDialog', () => ({ loadLookupDialog }));

function StandInDialog({
  onClose,
  canAdd,
  onOpenEntry,
  onAddAsNew,
}: {
  onClose: () => void;
  canAdd: boolean;
  onOpenEntry: (target: OpenEntry) => void;
  onAddAsNew: (photo: File) => void;
}) {
  return (
    <div role="dialog" data-can-add={String(canAdd)}>
      <button onClick={onClose}>close lookup</button>
      <button onClick={() => onOpenEntry(target)}>open match</button>
      <button
        onClick={() => {
          onClose();
          onAddAsNew(photo);
        }}
      >
        add as new
      </button>
    </div>
  );
}

function renderWithUpload(props: Parameters<typeof renderList>[0] = {}) {
  const uploadImage = vi.fn<
    (itemId: string, upload: PhotoUpload) => Promise<void>
  >(async () => {});
  useItemImagesMock.mockReturnValue({ ...defaultImagesState(), uploadImage });
  const onOpenEntry = vi.fn();
  renderList({ onOpenEntry, ...props });
  return { uploadImage, onOpenEntry };
}

beforeEach(() => {
  resetHookMocks({ useItemsMock, useItemImagesMock, useItemMutationsMock });
  useItemsMock.mockReturnValue(itemsState());
  loadLookupDialog.mockResolvedValue({ default: StandInDialog });
  vi.mocked(createItemsInCategory).mockReset();
  vi.mocked(createItemsInCategory).mockResolvedValue({
    data: null,
    error: null,
  } as never);
  // jsdom has no object URLs; only the two the preview uses are stood in, so `new URL` still works.
  URL.createObjectURL = () => 'blob:photo';
  URL.revokeObjectURL = () => {};
});
afterEach(() => {
  localStorage.removeItem(LOOKUP_STORAGE_KEY);
});

describe('ItemList photo lookup', () => {
  it('offers no lookup, and loads none of it, until this device turns it on', () => {
    renderWithUpload();

    expect(screen.queryByTestId('open-lookup')).toBeNull();
    expect(loadLookupDialog).not.toHaveBeenCalled();
  });

  it('opens the lookup from beside the search, and closes it', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    renderWithUpload();

    await userEvent.click(
      screen.getByRole('button', { name: 'Do I already have this?' }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveAttribute('data-can-add', 'true');

    await userEvent.click(screen.getByText('close lookup'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('tells the lookup a viewer cannot add entries here', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    renderWithUpload({ canEdit: false });

    await userEvent.click(screen.getByTestId('open-lookup'));

    expect(await screen.findByRole('dialog')).toHaveAttribute(
      'data-can-add',
      'false',
    );
  });

  it('hands an opened match up to the page', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    const { onOpenEntry } = renderWithUpload();

    await userEvent.click(screen.getByTestId('open-lookup'));
    await userEvent.click(await screen.findByText('open match'));

    expect(onOpenEntry).toHaveBeenCalledExactlyOnceWith(target);
  });

  it('starts with the search a lookup opened it with', () => {
    renderWithUpload({ initialQuery: 'Sixpence' });

    expect(screen.getByTestId('search-input')).toHaveValue('Sixpence');
  });

  it('adds the lookup photo to the new entry once it is saved, under the id it was saved with', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    const { uploadImage } = renderWithUpload();
    const user = userEvent.setup();

    await user.click(screen.getByTestId('open-lookup'));
    await user.click(await screen.findByText('add as new'));
    expect(await screen.findByTestId('item-create-photo')).toBeVisible();
    await user.type(await screen.findByTestId('item-title'), 'Sixpence');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(uploadImage).toHaveBeenCalledOnce());
    const [[, entries]] = vi.mocked(createItemsInCategory).mock.calls;
    const [{ id }] = entries as { id: string }[];
    expect(uploadImage).toHaveBeenCalledWith(id, expect.anything());
    expect(screen.queryByTestId('item-create-photo')).toBeNull();
  });

  it('adds no photo to an entry created without one', async () => {
    const { uploadImage } = renderWithUpload();
    const user = userEvent.setup();

    await user.click(screen.getByTestId('new-entry'));
    await user.type(await screen.findByTestId('item-title'), 'Florin');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(createItemsInCategory).toHaveBeenCalledOnce());
    expect(screen.queryByTestId('item-create-photo')).toBeNull();
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('asks before closing a new entry that would drop the lookup photo, and drops it on discard', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    const { uploadImage } = renderWithUpload();
    const user = userEvent.setup();

    await user.click(screen.getByTestId('open-lookup'));
    await user.click(await screen.findByText('add as new'));
    await screen.findByTestId('item-create-photo');
    await user.click(screen.getByTestId('dialog-close'));
    await user.click(await screen.findByTestId('confirm-accept'));

    expect(screen.queryByTestId('item-create-photo')).toBeNull();
    await user.click(screen.getByTestId('new-entry'));
    expect(await screen.findByTestId('item-title')).toBeVisible();
    expect(screen.queryByTestId('item-create-photo')).toBeNull();
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('takes a photo in the new-entry form, drops it, and adds the one picked last to the entry', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    const { uploadImage } = renderWithUpload();
    const other = new File(['jpeg2'], 'medal.jpg', { type: 'image/jpeg' });
    const user = userEvent.setup();
    await user.click(screen.getByTestId('new-entry'));

    await user.upload(
      await screen.findByTestId('suggestions-choose-photo'),
      photo,
    );
    expect(screen.getByTestId('item-create-photo')).toBeVisible();
    await user.click(screen.getByTestId('suggestions-remove-photo'));
    expect(screen.queryByTestId('item-create-photo')).toBeNull();
    await user.upload(screen.getByTestId('suggestions-choose-photo'), other);
    await user.type(screen.getByTestId('item-title'), 'Medal');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(uploadImage).toHaveBeenCalledOnce());
    expect(uploadImage).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ file: other }),
    );
    expect(screen.queryByTestId('item-title')).toBeNull();
  });
});
