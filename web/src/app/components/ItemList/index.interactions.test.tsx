// @vitest-environment jsdom
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  defaultImagesState,
  defaultMutationsState,
  item,
  itemsState,
  listTree,
  renderList,
  resetHookMocks,
} from './index.test-support';
import { LOOKUP_STORAGE_KEY } from '../Lookup/useLookupPreference';
import type { ImageEntry } from './types';
import type { useItems } from './useItems';
import type { useItemImages } from './useItemImages';
import type { useItemMutations } from './useItemMutations';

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

// jsdom decodes no image: the blur check would fall back only after the test has looked.
vi.mock('../../lib/photoSharpness', () => ({
  assessSharpness: async () => 'sharp',
}));

vi.mock('../Map/usePlaces', () => ({
  usePlaces: () => ({ places: [], loading: false, error: false }),
}));

const ITEM = item('item-1', { title: 'Seated Dime' });

const PHOTO: ImageEntry = {
  id: 'img-1',
  pathFull: 'uid/item-1/a.webp',
  urlFull: 'https://signed/a',
  pathThumb: undefined,
  urlThumb: undefined,
};

function imagesState(overrides: Record<string, unknown> = {}) {
  return {
    ...defaultImagesState(),
    images: { 'item-1': [PHOTO] } as Record<string, ImageEntry[]>,
    captureItemImagePaths: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

// A card shows its caption and actions only once its hero has loaded, which jsdom does only on request.
async function heroLoads() {
  fireEvent.load(await screen.findByRole('img'));
}

describe('the catalogue grid', () => {
  beforeEach(() => {
    resetHookMocks({ useItemsMock, useItemImagesMock, useItemMutationsMock });
    useItemsMock.mockReturnValue(itemsState({ items: [ITEM], total: 1 }));
    useItemImagesMock.mockReturnValue(imagesState());
  });

  it('hands a picked photograph to the entry it was picked for', async () => {
    const uploadImage = vi.fn();
    useItemImagesMock.mockReturnValue(imagesState({ uploadImage }));
    renderList();

    await heroLoads();
    const file = new File(['x'], 'photo.jpg', { type: 'image/jpeg' });
    await userEvent.upload(screen.getByLabelText('Add photo'), file);

    // The upload waits for the photo's blur check, which answers a tick later.
    await vi.waitFor(() =>
      expect(uploadImage).toHaveBeenCalledWith('item-1', { file: file }),
    );
  });

  it('deletes the entry the delete button belongs to', async () => {
    const removeItem = vi.fn();
    useItemMutationsMock.mockReturnValue({
      ...defaultMutationsState(),
      removeItem,
    });
    renderList();
    await heroLoads();

    await userEvent.click(screen.getByTestId('delete-entry'));

    expect(removeItem).toHaveBeenCalledWith('item-1');
  });

  it('deletes a photograph against the entry it hangs on', async () => {
    const deleteImage = vi.fn();
    useItemImagesMock.mockReturnValue(imagesState({ deleteImage }));
    renderList();
    await heroLoads();

    await userEvent.click(screen.getByRole('button', { name: 'Delete photo' }));

    expect(deleteImage).toHaveBeenCalledWith('item-1', PHOTO);
  });

  it('opens the editor for the entry and closes it again', async () => {
    renderList();
    await heroLoads();

    await userEvent.click(screen.getByTestId('edit-entry'));
    const dialog = await screen.findByRole('dialog');
    // The form itself is a lazy chunk, so the dialog frame arrives first.
    expect(
      await within(dialog).findByDisplayValue('Seated Dime'),
    ).toBeVisible();

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Close' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('falls back to a blank title if the entry leaves the list while its carousel is open', async () => {
    const { rerender } = renderList();
    await heroLoads();
    await userEvent.click(screen.getByAltText('Seated Dime, photo 1'));
    expect(
      screen.getByRole('dialog', { name: 'Full size photo' }),
    ).toBeVisible();

    useItemsMock.mockReturnValue(itemsState({ items: [], total: 0 }));
    rerender(listTree());

    expect(screen.getByAltText(', photo 1')).toBeInTheDocument();
  });

  it('signs the photographs past the card once its carousel opens, and not before', async () => {
    const images = imagesState({
      images: {
        'item-1': [PHOTO, { id: 'img-9', pathFull: 'uid/item-1/z.webp' }],
      },
    });
    useItemImagesMock.mockReturnValue(images);
    renderList();
    await heroLoads();
    expect(images.signAllFor).not.toHaveBeenCalled();

    await userEvent.click(screen.getByAltText('Seated Dime, photo 1'));

    expect(images.signAllFor).toHaveBeenCalledWith('item-1');
  });

  it('signs them for the edit form too, which lets any of them be read for suggestions', async () => {
    const images = imagesState({
      images: {
        'item-1': [PHOTO, { id: 'img-9', pathFull: 'uid/item-1/z.webp' }],
      },
    });
    useItemImagesMock.mockReturnValue(images);
    renderList();
    await heroLoads();

    await userEvent.click(screen.getByTestId('edit-entry'));

    expect(images.signAllFor).toHaveBeenCalledWith('item-1');
  });

  it('offers suggestions in the edit form from the photos the entry has by then', async () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
    const { rerender } = renderList();
    await heroLoads();
    await userEvent.click(screen.getByTestId('edit-entry'));
    expect(await screen.findByTestId('suggestions-stored-photo')).toBeVisible();

    const back = { ...PHOTO, id: 'img-9' };
    useItemImagesMock.mockReturnValue(
      imagesState({ images: { 'item-1': [PHOTO, back] } }),
    );
    rerender(listTree());

    expect(screen.getAllByTestId('suggestions-photo-choice')).toHaveLength(2);
    localStorage.removeItem(LOOKUP_STORAGE_KEY);
  });

  it('asks for no top-up when every photograph is already signed', async () => {
    const images = imagesState();
    useItemImagesMock.mockReturnValue(images);
    renderList();
    await heroLoads();

    await userEvent.click(screen.getByAltText('Seated Dime, photo 1'));

    expect(images.signAllFor).not.toHaveBeenCalled();
  });

  it('closes the new-entry dialog from its own close button', async () => {
    renderList();

    await userEvent.click(screen.getByRole('button', { name: 'New entry' }));
    const dialog = await screen.findByRole('dialog');

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Close' }),
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('confirms and discards an in-progress new entry when closed while dirty', async () => {
    renderList();

    await userEvent.click(screen.getByRole('button', { name: 'New entry' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(
      await within(dialog).findByTestId('item-title'),
      'Roman coin',
    );

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Close' }),
    );
    expect(
      await screen.findByText('Discard your changes?'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('confirm-accept'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
