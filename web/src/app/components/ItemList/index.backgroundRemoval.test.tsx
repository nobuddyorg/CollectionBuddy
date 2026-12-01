// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { PhotoUpload } from '../../data/photoType';
import {
  defaultImagesState,
  item,
  itemsState,
  renderList,
  resetHookMocks,
} from './index.test-support';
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

// The feature's import() sites, spied on but still loading the real review.
const load = vi.hoisted(() => ({
  loadBackgroundRemoval: vi.fn(),
  loadCutoutReview: vi.fn(),
}));
vi.mock('../BackgroundRemoval/load', () => load);

// No model in tests: the cut-out itself is always a stand-in.
const removeBackground = vi.hoisted(() => vi.fn());
vi.mock('../../lib/backgroundRemoval', async (importActual) => ({
  ...(await importActual<typeof import('../../lib/backgroundRemoval')>()),
  removeBackground,
}));

// jsdom decodes no image, so the blur check answers as each test says.
const assessSharpness = vi.hoisted(() =>
  vi.fn<(file: Blob) => Promise<'sharp' | 'blurry'>>(),
);
vi.mock('../../lib/photoSharpness', () => ({ assessSharpness }));

// The stored photograph a viewer's Remove background loads.
const downloadImageObject = vi.hoisted(() => vi.fn());
vi.mock('../../data/images', async (importActual) => ({
  ...(await importActual<typeof import('../../data/images')>()),
  downloadImageObject,
}));

const photo = new File(['jpeg'], 'coin.jpg', { type: 'image/jpeg' });

function renderWithUpload() {
  const uploadImage = vi.fn<
    (itemId: string, photo: PhotoUpload) => Promise<void>
  >(async () => {});
  useItemImagesMock.mockReturnValue({ ...defaultImagesState(), uploadImage });
  renderList();
  return uploadImage;
}

async function pickPhoto() {
  const card = screen.getByTestId('item-card');
  await userEvent.upload(within(card).getAllByTestId('upload-photo')[0], photo);
}

beforeEach(() => {
  resetHookMocks({ useItemsMock, useItemImagesMock, useItemMutationsMock });
  localStorage.removeItem('removeBackground');
  useItemsMock.mockReturnValue(itemsState({ items: [item('1')], total: 1 }));
  load.loadBackgroundRemoval.mockReset();
  load.loadCutoutReview
    .mockReset()
    .mockImplementation(() => import('../BackgroundRemoval/CutoutReview'));
  removeBackground.mockReset();
  assessSharpness.mockReset().mockResolvedValue('sharp');
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: () => 'blob:x',
      revokeObjectURL: () => {},
    }),
  );
});

describe('ItemList background removal', () => {
  it('uploads a picked photo directly, loading nothing of the feature, while the opt-in is off', async () => {
    const uploadImage = renderWithUpload();

    await pickPhoto();

    await vi.waitFor(() =>
      expect(uploadImage).toHaveBeenCalledWith('1', { file: photo }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(load.loadCutoutReview).not.toHaveBeenCalled();
    expect(load.loadBackgroundRemoval).not.toHaveBeenCalled();
    expect(removeBackground).not.toHaveBeenCalled();
  });

  it('asks about a blurry photo first, and uploads it once kept anyway', async () => {
    assessSharpness.mockResolvedValue('blurry');
    const uploadImage = renderWithUpload();

    await pickPhoto();
    const dialog = await screen.findByRole('dialog', { name: 'Blurry photo' });
    expect(uploadImage).not.toHaveBeenCalled();
    expect(load.loadCutoutReview).not.toHaveBeenCalled();

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Keep anyway' }),
    );

    await vi.waitFor(() =>
      expect(uploadImage).toHaveBeenCalledWith('1', { file: photo }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('uploads nothing of a blurry photo skipped', async () => {
    assessSharpness.mockResolvedValue('blurry');
    const uploadImage = renderWithUpload();
    await pickPhoto();
    const dialog = await screen.findByRole('dialog', { name: 'Blurry photo' });

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Skip this photo' }),
    );

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(uploadImage).not.toHaveBeenCalled();
  });

  it('falls back to the original when the cut-out fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.setItem('removeBackground', 'on');
    removeBackground.mockRejectedValue(new Error('HTTP 404'));
    const uploadImage = renderWithUpload();

    await pickPhoto();

    const dialog = screen.getByRole('dialog', { name: 'Remove background' });
    expect(uploadImage).not.toHaveBeenCalled();
    expect(
      await within(dialog).findByText(/The background could not be removed/),
    ).toBeInTheDocument();
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Keep original' }),
    );
    expect(uploadImage).toHaveBeenCalledWith('1', { file: photo });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('uploads the accepted cut-out as a transparent PNG', async () => {
    localStorage.setItem('removeBackground', 'on');
    const blob = new Blob(['png'], { type: 'image/png' });
    removeBackground.mockResolvedValue({
      blob,
      width: 4,
      height: 4,
      mode: 'ellipse',
      fillRatio: 1,
    });
    const uploadImage = renderWithUpload();

    await pickPhoto();
    const use = await screen.findByRole('button', {
      name: 'Use without background',
    });
    await vi.waitFor(() => expect(use).toBeEnabled());
    await userEvent.click(use);

    expect(uploadImage).toHaveBeenCalledOnce();
    const [itemId, { file, encoding }] = uploadImage.mock.calls[0];
    expect(itemId).toBe('1');
    expect(file.type).toBe('image/png');
    expect(encoding).toBe('transparent');
  });

  it('removes the background of a stored photo from the viewer, and puts the cut-out in its place', async () => {
    localStorage.setItem('removeBackground', 'on');
    load.loadBackgroundRemoval.mockImplementation(
      () => import('../../lib/backgroundRemoval'),
    );
    const blob = new Blob(['png'], { type: 'image/png' });
    removeBackground.mockResolvedValue({
      blob,
      width: 4,
      height: 4,
      mode: 'ellipse',
      fillRatio: 1,
    });
    downloadImageObject.mockResolvedValue({
      data: new Blob(['webp'], { type: 'image/webp' }),
      error: null,
    });
    const stored = {
      id: 'img-1',
      pathFull: '1/1.webp',
      urlFull: 'https://example.com/1.webp',
    };
    const replaceImage = vi.fn<
      (
        itemId: string,
        image: typeof stored,
        photo: PhotoUpload,
      ) => Promise<void>
    >(async () => {});
    const uploadImage = vi.fn(async () => {});
    useItemImagesMock.mockReturnValue({
      ...defaultImagesState(),
      images: { '1': [stored] },
      uploadImage,
      replaceImage,
    });
    renderList();

    await userEvent.click(screen.getByAltText('Item 1, image 1'));
    await userEvent.click(screen.getByRole('button', { name: 'Edit photo' }));
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Full size image' })).getByRole(
        'button',
        { name: 'Remove background' },
      ),
    );

    // The viewer stays open: the cut-out shows in the photo's place, under the panel's Apply, then the session's Save.
    const viewer = screen.getByRole('dialog', { name: 'Full size image' });
    expect(downloadImageObject).toHaveBeenCalledWith('1/1.webp');
    const apply = within(viewer).getByRole('button', { name: 'Apply' });
    await vi.waitFor(() => expect(apply).toBeEnabled());
    expect(load.loadCutoutReview).not.toHaveBeenCalled();
    await userEvent.click(apply);
    await userEvent.click(within(viewer).getByRole('button', { name: 'Save' }));

    await vi.waitFor(() => expect(replaceImage).toHaveBeenCalledOnce());
    expect(uploadImage).not.toHaveBeenCalled();
    expect(assessSharpness).not.toHaveBeenCalled();
    const [itemId, image, { file, encoding }] = replaceImage.mock.calls[0];
    expect([itemId, image]).toEqual(['1', stored]);
    expect(file.type).toBe('image/png');
    expect(encoding).toBe('transparent');
  });

  it('offers no Remove background in the viewer while the opt-in is off', async () => {
    useItemImagesMock.mockReturnValue({
      ...defaultImagesState(),
      images: {
        '1': [
          {
            id: 'img-1',
            pathFull: '1/1.webp',
            urlFull: 'https://example.com/1.webp',
          },
        ],
      },
    });
    renderList();

    await userEvent.click(screen.getByAltText('Item 1, image 1'));

    expect(
      screen.queryByRole('button', { name: 'Remove background' }),
    ).toBeNull();
  });
});
