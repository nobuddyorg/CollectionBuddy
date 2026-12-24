// @vitest-environment jsdom
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { ImageListRow } from '../../data/images';
import {
  acceptConfirmation,
  commitDeferredDelete,
  ToastConfirmWrapper,
} from '../providers.test-support';
import { clearImageCache } from './imageCache';
import ItemList from './index';
import { item } from './item.test-support';
import { clearPendingDeletes } from './pendingDeletes';

// The real hooks over a small database: what a delete hides has to hold across all three of them.
const database = vi.hoisted(() => ({
  collections: new Map<string, string[]>(),
  photos: new Map<string, ImageListRow[]>(),
}));

vi.mock('../../data/itemPage', () => ({
  listItems: vi.fn(
    async ({
      categoryId,
      from,
      to,
    }: {
      categoryId: string;
      from: number;
      to: number;
    }) => {
      const ids = database.collections.get(categoryId) ?? [];
      const onPage = ids.slice(from, to + 1);
      return {
        data: onPage.map((id) => item(id)),
        error: null,
        count: ids.length,
        imageRows: onPage.flatMap((id) => database.photos.get(id) ?? []),
      };
    },
  ),
}));

vi.mock('../../data/items', () => ({
  deleteItem: vi.fn(async (id: string) => {
    for (const [categoryId, ids] of database.collections) {
      database.collections.set(
        categoryId,
        ids.filter((listed) => listed !== id),
      );
    }
    return { error: null };
  }),
}));

const listImagesForItems = vi.hoisted(() =>
  vi.fn(async (ids: string[]) => ({
    data: ids.flatMap((id) => database.photos.get(id) ?? []),
    error: null,
  })),
);
vi.mock('../../data/images', async (importActual) => ({
  ...(await importActual<typeof import('../../data/images')>()),
  listImagesForItems,
  removeImageObjects: vi.fn(async () => ({ error: null })),
  createSignedUrls: vi.fn(async (paths: string[]) => ({
    data: paths.map((path) => ({ path, signedUrl: `https://signed/${path}` })),
    error: null,
  })),
  createImageRow: vi.fn(async ({ item_id }: { item_id: string }) => {
    const added = photo(item_id, 'uploaded');
    database.photos.get(item_id)!.push(added);
    return { data: added, error: null };
  }),
}));

vi.mock('./storePhoto', () => ({
  storePhotoPair: async (item_id: string) => ({ row: { item_id } }),
}));
vi.mock('../Lookup/indexInBackground', () => ({ indexInBackground: vi.fn() }));
vi.mock('../../lib/photoSharpness', () => ({
  assessSharpness: async () => 'sharp',
}));

function photo(itemId: string, id: string): ImageListRow {
  return {
    id: `${itemId}-${id}`,
    item_id: itemId,
    path_full: `${itemId}/${id}.webp`,
    path_thumb: null,
  };
}

function fill(categoryId: string, count: number) {
  const ids = Array.from({ length: count }, (_, i) => `${categoryId}-${i + 1}`);
  database.collections.set(categoryId, ids);
  for (const id of ids) database.photos.set(id, [photo(id, 'first')]);
}

// Keyed as page.tsx keys it: another collection is another list.
const tree = (categoryId: string) => (
  <ToastConfirmWrapper>
    <ItemList
      key={categoryId}
      categoryId={categoryId}
      categoryName="Coins"
      canEdit
      onOpenEntry={vi.fn()}
    />
  </ToastConfirmWrapper>
);

const titles = () =>
  screen.queryAllByTestId('item-card-title').map((title) => title.textContent);
const cardOf = (title: string) =>
  screen
    .getAllByTestId('item-card')
    .find((card) => within(card).queryByText(title) !== null)!;

/** A card shows its title and actions once its photo has loaded, which jsdom does only on request. */
async function showsPhotos(count: number) {
  await waitFor(() =>
    expect(screen.getAllByTestId('item-image')).toHaveLength(count),
  );
  for (const image of screen.getAllByTestId('item-image'))
    fireEvent.load(image);
}

async function deleteEntry(title: string) {
  await userEvent.click(within(cardOf(title)).getByTestId('delete-entry'));
  await acceptConfirmation();
}

const undo = async () =>
  userEvent.click(await screen.findByRole('button', { name: 'Undo' }));

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  database.collections.clear();
  database.photos.clear();
  clearImageCache();
  clearPendingDeletes();
  listImagesForItems.mockClear();
});

describe('ItemList around a delete inside its undo window', () => {
  it('keeps a photo uploaded since the page was read when another entry is deleted and undone', async () => {
    fill('coins', 3);
    render(tree('coins'));
    await showsPhotos(3);
    await userEvent.upload(
      within(cardOf('Item coins-1')).getAllByTestId('upload-photo')[0],
      new File(['x'], 'photo.png', { type: 'image/png' }),
    );
    const photosOfFirst = () =>
      within(cardOf('Item coins-1')).getAllByTestId('item-image');
    await waitFor(() => expect(photosOfFirst()).toHaveLength(2));
    listImagesForItems.mockClear();

    await deleteEntry('Item coins-2');
    await undo();
    await showsPhotos(4);

    expect(titles()).toEqual(['Item coins-1', 'Item coins-2', 'Item coins-3']);
    expect(photosOfFirst()).toHaveLength(2);
    // Neither the delete nor its Undo reads the page's photos again.
    expect(listImagesForItems).not.toHaveBeenCalled();
  });

  it('keeps the entry gone when another collection is opened and left again, even after the commit', async () => {
    fill('coins', 3);
    fill('stamps', 1);
    const { rerender } = render(tree('coins'));
    await showsPhotos(3);
    await deleteEntry('Item coins-2');

    rerender(tree('stamps'));
    await showsPhotos(1);
    rerender(tree('coins'));
    await showsPhotos(2);
    expect(titles()).toEqual(['Item coins-1', 'Item coins-3']);

    await commitDeferredDelete();
    await waitFor(() =>
      expect(database.collections.get('coins')).toHaveLength(2),
    );
    expect(titles()).toEqual(['Item coins-1', 'Item coins-3']);
  });

  it('brings the entry back on Undo in the list opened since, in its place', async () => {
    fill('coins', 3);
    fill('stamps', 1);
    const { rerender } = render(tree('coins'));
    await showsPhotos(3);
    await deleteEntry('Item coins-2');
    rerender(tree('stamps'));
    await showsPhotos(1);
    rerender(tree('coins'));
    await showsPhotos(2);

    await undo();
    await showsPhotos(3);

    expect(titles()).toEqual(['Item coins-1', 'Item coins-2', 'Item coins-3']);
  });

  it('puts an undone entry back on its own page, not among the page shown now', async () => {
    fill('coins', 11);
    render(tree('coins'));
    await showsPhotos(9);
    await deleteEntry('Item coins-5');
    await userEvent.click(screen.getAllByTestId('page-next')[0]);
    await showsPhotos(2);

    await undo();
    expect(titles()).toEqual(['Item coins-10', 'Item coins-11']);

    await userEvent.click(screen.getAllByTestId('page-previous')[0]);
    await showsPhotos(9);
    expect(titles()[4]).toBe('Item coins-5');
  });

  it('shows an empty collection, not a skeleton, once its only entry is deleted, wherever the delete was made', async () => {
    fill('coins', 1);
    fill('stamps', 1);
    const { rerender } = render(tree('coins'));
    await showsPhotos(1);
    await deleteEntry('Item coins-1');
    expect(screen.getByText('No entries yet')).toBeVisible();

    rerender(tree('stamps'));
    await showsPhotos(1);
    rerender(tree('coins'));

    expect(await screen.findByText('No entries yet')).toBeVisible();
  });
});
