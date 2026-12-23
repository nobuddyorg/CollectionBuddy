// @vitest-environment jsdom
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  createSignedUrls,
  deleteImageRow,
  listImagesForItems,
  removeImageObjects,
} from '../../data/images';
import {
  acceptConfirmation,
  commitDeferredDelete,
} from '../providers.test-support';
import { clearImageCache } from './imageCache';
import {
  acceptsUploads,
  entry,
  renderItemImages,
  resetImageTestState,
  row,
  signsEverything,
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

// The real one needs a canvas and a Worker; the bytes don't matter here.
vi.mock('../../lib/imageCompression', () => ({
  compressPhoto: vi.fn(
    async (file: File) =>
      new File(['compressed'], file.name, { type: 'image/webp' }),
  ),
}));

// The row outlives its toast's undo window, so every listing in that window still carries it.
function listsDeletedAndNew() {
  vi.mocked(listImagesForItems).mockResolvedValue({
    data: [row('img-1', 'item-1'), row('img-new', 'item-1')],
    error: null,
  });
}

describe('useItemImages re-listing around a photograph delete', () => {
  const deleted = entry('img-1', 'item-1');

  beforeEach(() => {
    resetImageTestState();
    signsEverything();
    acceptsUploads();
  });

  async function deletedInsideUndoWindow() {
    const hook = await withOnePhotograph();
    act(() => {
      void hook.result.current.deleteImage('item-1', deleted);
    });
    await acceptConfirmation();
    listsDeletedAndNew();
    return hook;
  }

  it('keeps it gone when another photograph is uploaded inside its undo window', async () => {
    const { result } = await deletedInsideUndoWindow();

    await act(async () => {
      await result.current.uploadImage('item-1', {
        file: new File(['x'], 'photo.jpg', { type: 'image/jpeg' }),
      });
    });

    expect(result.current.images['item-1']).toEqual([
      entry('img-new', 'item-1'),
    ]);
  });

  it('keeps it gone when the page re-lists inside its undo window', async () => {
    const { result } = await deletedInsideUndoWindow();

    await act(async () => {
      await result.current.refreshAllImages(['item-1']);
    });

    expect(result.current.images['item-1']).toEqual([
      entry('img-new', 'item-1'),
    ]);
  });

  it('keeps it gone once committed, even from a listing read before the commit', async () => {
    vi.mocked(removeImageObjects).mockResolvedValue({ error: null } as never);
    vi.mocked(deleteImageRow).mockResolvedValue({
      data: { id: 'img-1' },
      error: null,
    } as never);
    const { result } = await deletedInsideUndoWindow();
    await commitDeferredDelete();

    await act(async () => {
      await result.current.showImages(['item-1'], [row('img-1', 'item-1')]);
    });

    expect(result.current.images['item-1']).toEqual([]);
  });

  it('lists it again after undo', async () => {
    const { result } = await deletedInsideUndoWindow();
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));

    await act(async () => {
      await result.current.refreshAllImages(['item-1']);
    });

    expect(result.current.images['item-1']).toEqual([
      deleted,
      entry('img-new', 'item-1'),
    ]);
  });

  it('lists it again after its delete failed', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    vi.mocked(removeImageObjects).mockResolvedValue({ error: null } as never);
    vi.mocked(deleteImageRow).mockResolvedValue({
      data: null,
      error: new Error('rls'),
    } as never);
    const { result } = await deletedInsideUndoWindow();
    await commitDeferredDelete();
    await vi.waitFor(() => expect(consoleError).toHaveBeenCalled());

    await act(async () => {
      await result.current.refreshAllImages(['item-1']);
    });

    expect(result.current.images['item-1']).toEqual([
      deleted,
      entry('img-new', 'item-1'),
    ]);
    consoleError.mockRestore();
  });
});

// Whatever the collector does while a listing waits for its signatures has to outlast the answer.
describe('useItemImages while photographs are being signed', () => {
  const deleted = entry('img-0', 'item-1');
  const idsOf = (images: { id: string }[]) => images.map(({ id }) => id);

  beforeEach(() => {
    resetImageTestState();
    signsEverything();
    acceptsUploads();
  });

  /** Seven photographs, two past the plates, and signing held until the returned function is called. */
  async function withSigningHeld() {
    const hook = renderItemImages();
    const rows = Array.from({ length: 7 }, (_, i) => row(`img-${i}`, 'item-1'));
    await act(async () => {
      await hook.result.current.showImages(['item-1'], rows);
    });
    vi.mocked(listImagesForItems).mockResolvedValue({
      data: [...rows, row('img-new', 'item-1')],
      error: null,
    });
    const answers: (() => void)[] = [];
    vi.mocked(createSignedUrls).mockImplementation(
      (paths: string[]) =>
        new Promise((resolve) => {
          answers.push(() =>
            resolve({
              data: paths.map((path) => ({
                path,
                signedUrl: `signed://${path}`,
              })),
              error: null,
            }),
          );
        }) as never,
    );
    const answer = () =>
      act(async () => {
        for (const resolve of answers.splice(0)) resolve();
      });
    return { ...hook, answer };
  }

  it('keeps a photograph gone that was deleted while the carousel signed the rest', async () => {
    const { result, answer } = await withSigningHeld();
    act(() => void result.current.signAllFor('item-1'));

    act(() => void result.current.deleteImage('item-1', deleted));
    await acceptConfirmation();
    await answer();

    expect(result.current.images['item-1']).toEqual(
      [1, 2, 3, 4, 5, 6].map((i) => entry(`img-${i}`, 'item-1')),
    );
  });

  it('keeps an order chosen while the carousel signed the rest', async () => {
    const { result, answer } = await withSigningHeld();
    act(() => void result.current.signAllFor('item-1'));

    act(() =>
      result.current.updateItemImages('item-1', (entries) =>
        entries.toReversed(),
      ),
    );
    await answer();

    expect(idsOf(result.current.images['item-1'])[0]).toBe('img-6');
  });

  async function uploadedAndBeingSigned(
    hook: Awaited<ReturnType<typeof withSigningHeld>>,
  ) {
    // Emptied, so the upload's re-list has to sign, and wait.
    clearImageCache();
    vi.mocked(createSignedUrls).mockClear();
    act(() => {
      void hook.result.current.uploadImage('item-1', {
        file: new File(['x'], 'photo.jpg', { type: 'image/jpeg' }),
      });
    });
    await vi.waitFor(() => expect(createSignedUrls).toHaveBeenCalled());
  }

  it('keeps a photograph gone that was deleted while an upload was being listed', async () => {
    const hook = await withSigningHeld();
    await uploadedAndBeingSigned(hook);

    act(() => void hook.result.current.deleteImage('item-1', deleted));
    await acceptConfirmation();
    await hook.answer();
    await hook.answer();

    expect(idsOf(hook.result.current.images['item-1'])).toEqual([
      'img-1',
      'img-2',
      'img-3',
      'img-4',
      'img-5',
      'img-6',
      'img-new',
    ]);
  });

  it('keeps a photograph put back by Undo while an upload was being listed', async () => {
    const hook = await withSigningHeld();
    act(() => void hook.result.current.deleteImage('item-1', deleted));
    await acceptConfirmation();
    await hook.answer();
    await uploadedAndBeingSigned(hook);

    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    await hook.answer();

    expect(hook.result.current.images['item-1'][0]).toEqual(deleted);
    expect(hook.result.current.images['item-1']).toHaveLength(8);
  });

  // Opening another collection and coming back mounts the list afresh, inside the undo window.
  it('keeps a photograph gone in a list mounted after its delete, until Undo', async () => {
    const first = await withOnePhotograph();
    act(() => {
      void first.result.current.deleteImage('item-1', entry('img-1', 'item-1'));
    });
    await acceptConfirmation();

    const second = await withOnePhotograph();
    expect(second.result.current.images['item-1']).toEqual([]);

    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(second.result.current.images['item-1']).toEqual([
      entry('img-1', 'item-1'),
    ]);
  });
});
