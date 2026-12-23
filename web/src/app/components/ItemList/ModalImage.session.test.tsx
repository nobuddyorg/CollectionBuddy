// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PhotoUpload } from '../../data/photoType';
import type { Adjustment } from '../../lib/photoAdjustment';
import {
  mountAppRoot,
  removeAppRoot,
} from '../CenteredModal/appRoot.test-support';
import { ToastConfirmWrapper } from '../providers.test-support';
import { ModalImage } from './ModalImage';
import type { ImageEntry } from './types';
import { openEdits } from './viewerTools.test-support';

const downloadImageObject = vi.hoisted(() => vi.fn());
vi.mock('../../data/images', () => ({ downloadImageObject }));
const adjustPhoto = vi.hoisted(() =>
  vi.fn<(file: Blob, adjustment: Adjustment) => Promise<PhotoUpload>>(),
);
vi.mock('../../lib/photoAdjust', () => ({ adjustPhoto }));

const photo = (name: string): ImageEntry => ({
  id: `id-${name}`,
  pathFull: `${name}.webp`,
  urlFull: `https://example.test/${name}.webp`,
});
const stored = new Blob(['stored'], { type: 'image/webp' });
const step = (name: string): PhotoUpload => ({
  file: new File([name], `${name}.png`, { type: 'image/png' }),
  encoding: 'transparent',
});

function renderModal(
  overrides: Partial<Parameters<typeof ModalImage>[0]> = {},
) {
  const props = {
    images: [photo('a'), photo('b')],
    index: 1 as number | null,
    itemTitle: 'Blue Mauritius',
    onIndexChange: vi.fn(),
    onClose: vi.fn(),
    onDelete: vi.fn(),
    onEdit: vi.fn(async () => true),
    ...overrides,
  };
  const view = render(
    <ToastConfirmWrapper>
      <ModalImage {...props} />
    </ToastConfirmWrapper>,
  );
  return {
    ...props,
    rerender: (next: Partial<Parameters<typeof ModalImage>[0]>) =>
      view.rerender(
        <ToastConfirmWrapper>
          <ModalImage {...{ ...props, ...next }} />
        </ToastConfirmWrapper>,
      ),
  };
}

const toggle = () => screen.getByRole('button', { name: 'Edit photo' });
const tools = () => screen.queryByRole('group', { name: 'Photo edits' });
const panel = () => screen.queryByTestId('edit-session');

/** One adjustment applied as a step, the session's photo becoming `result`. */
async function applyStep(result: PhotoUpload) {
  adjustPhoto.mockResolvedValueOnce(result);
  await openEdits();
  await userEvent.click(screen.getByRole('button', { name: 'Adjust' }));
  fireEvent.change(screen.getByTestId('adjust-brightness'), {
    target: { value: '120' },
  });
  await userEvent.click(screen.getByTestId('adjust-apply'));
}

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mountAppRoot();
  downloadImageObject.mockReset();
  downloadImageObject.mockResolvedValue({ data: stored, error: null });
  adjustPhoto.mockReset();
  vi.stubGlobal(
    'URL',
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => `blob:${(blob as File).name}`,
      revokeObjectURL: () => {},
    }),
  );
});

afterEach(() => {
  removeAppRoot();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the Edit button', () => {
  it('starts closed, the edits hidden behind it', () => {
    renderModal();

    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(toggle()).not.toHaveAttribute('aria-controls');
    expect(tools()).toBeNull();
    expect(panel()).toBeNull();
  });

  it('reads the stored photo once, holding the edits until it is read', async () => {
    let read!: (value: unknown) => void;
    downloadImageObject.mockReturnValue(
      new Promise((resolve) => {
        read = resolve;
      }),
    );
    renderModal();

    await userEvent.click(toggle());

    expect(downloadImageObject).toHaveBeenCalledExactlyOnceWith('b.webp');
    expect(
      within(panel()!).getByRole('status', { name: 'Reading the photo…' }),
    ).toBeInTheDocument();
    expect(
      within(tools()!).getByRole('button', { name: 'Rotate' }),
    ).toBeDisabled();
    await act(async () => read({ data: stored, error: null }));
    expect(
      within(tools()!).getByRole('button', { name: 'Rotate' }),
    ).toBeEnabled();
  });

  it('opens the edits in order, holding Delete, Make cover and paging meanwhile', async () => {
    renderModal({ offerRemoveBackground: true });

    await openEdits();

    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(toggle()).toHaveAttribute('aria-controls', tools()!.id);
    expect(
      within(tools()!)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      'Remove background',
      'Crop to the item',
      'Crop by hand',
      'Rotate',
      'Adjust',
    ]);
    expect(screen.getByTestId('delete-image')).toBeDisabled();
    expect(screen.getByTestId('make-cover')).toBeDisabled();
    expect(screen.queryByTestId('next-image')).not.toBeInTheDocument();
  });

  it('offers neither model tool unless this browser opted in', async () => {
    renderModal();

    await openEdits();

    expect(
      within(tools()!)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Crop by hand', 'Rotate', 'Adjust']);
  });

  it('leaves an unchanged session at a second click, asking nothing', async () => {
    renderModal();
    await openEdits();

    await userEvent.click(toggle());

    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(panel()).toBeNull();
    expect(screen.queryByTestId('confirm-accept')).not.toBeInTheDocument();
  });

  it('opens from the keyboard; Escape leaves it, focus back on Edit, before a second Escape closes the viewer', async () => {
    const { onClose } = renderModal();
    toggle().focus();

    await userEvent.keyboard('{Enter}');
    await act(async () => {});
    expect(tools()).not.toBeNull();
    within(tools()!).getByRole('button', { name: 'Rotate' }).focus();

    await userEvent.keyboard('{Escape}');
    expect(tools()).toBeNull();
    expect(toggle()).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('gives way to an edit’s own panel, and comes back once it ends', async () => {
    renderModal();
    await openEdits();

    await userEvent.click(screen.getByRole('button', { name: 'Adjust' }));
    expect(tools()).toBeNull();
    expect(panel()).toBeNull();
    expect(toggle()).toBeDisabled();

    await userEvent.click(screen.getByTestId('adjust-cancel'));
    expect(tools()).not.toBeNull();
    expect(panel()).not.toBeNull();
  });

  it('stays in once an edit or Undo changes the photo, so the result is not covered, the session going on', async () => {
    renderModal();
    await applyStep(step('first'));

    expect(tools()).toBeNull();
    expect(panel()).not.toBeNull();
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(toggle());
    expect(tools()).not.toBeNull();
    expect(screen.getByTestId('session-undo')).toBeEnabled();

    await userEvent.click(screen.getByTestId('session-undo'));
    expect(tools()).toBeNull();
    expect(panel()).not.toBeNull();
  });

  it('moves focus into the edit’s panel, and back to Edit once it is cancelled or applied', async () => {
    renderModal();
    await openEdits();

    await userEvent.click(screen.getByRole('button', { name: 'Adjust' }));
    expect(screen.getByRole('group', { name: 'Adjust photo' })).toHaveFocus();

    await userEvent.click(screen.getByTestId('adjust-cancel'));
    expect(toggle()).toHaveFocus();

    await applyStep(step('first'));
    expect(toggle()).toHaveFocus();
  });

  it('gives focus back to Edit once the session is saved', async () => {
    renderModal();
    await applyStep(step('first'));

    await userEvent.click(screen.getByTestId('session-save'));

    expect(toggle()).toHaveFocus();
  });

  it('fetches no other photo ahead while one is being edited', async () => {
    const nextPhoto = vi.fn();
    vi.stubGlobal('Image', nextPhoto);
    renderModal();
    await openEdits();

    fireEvent.load(screen.getByTestId('viewer-photo'));
    expect(nextPhoto).not.toHaveBeenCalled();

    await userEvent.click(toggle());
    expect(nextPhoto).toHaveBeenCalledOnce();
  });

  it('waits while the entry is busy', () => {
    renderModal({ busy: true });
    expect(toggle()).toBeDisabled();
  });

  it('is not there for someone the collection is only shared with to view', () => {
    renderModal({ readOnly: true });
    expect(screen.queryByRole('button', { name: 'Edit photo' })).toBeNull();
  });

  it('says so, and opens nothing, when the stored photo cannot be read', async () => {
    downloadImageObject.mockResolvedValue({
      data: null,
      error: new Error('Object not found'),
    });
    renderModal();

    await openEdits();

    expect(panel()).toBeNull();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'This photo could not be loaded to edit it. Please try again.',
    );
    expect(console.error).toHaveBeenCalledWith(
      'load photo for editing',
      new Error('Object not found'),
    );
  });

  it('drops a read that lands after the session was left', async () => {
    let read!: (value: unknown) => void;
    downloadImageObject.mockReturnValue(
      new Promise((resolve) => {
        read = resolve;
      }),
    );
    renderModal();
    await userEvent.click(toggle());

    await userEvent.click(screen.getByTestId('session-cancel'));
    await act(async () => read({ data: stored, error: null }));

    expect(panel()).toBeNull();
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows no session for a photo it was not opened on', async () => {
    const view = renderModal();
    await openEdits();

    view.rerender({ images: [photo('a')] });

    expect(panel()).toBeNull();
    expect(toggle()).toBeEnabled();
  });
});

describe('an edit session', () => {
  it('has nothing to undo or save until an edit is applied', async () => {
    renderModal();
    await openEdits();

    expect(screen.getByTestId('session-undo')).toBeDisabled();
    expect(screen.getByTestId('session-save')).toBeDisabled();
    expect(screen.getByTestId('session-cancel')).toBeEnabled();
  });

  it('shows each applied edit from memory, the next edit starting from it', async () => {
    renderModal();
    await applyStep(step('first'));

    expect(screen.getByTestId('viewer-photo')).toHaveAttribute(
      'src',
      'blob:first.png',
    );
    await applyStep(step('second'));

    expect(adjustPhoto.mock.calls[0][0]).toBe(stored);
    expect(await adjustPhoto.mock.calls[1][0].text()).toBe('first');
    expect(screen.getByTestId('viewer-photo')).toHaveAttribute(
      'src',
      'blob:second.png',
    );
  });

  it('takes back one edit at a time, down to the stored photo', async () => {
    renderModal();
    await applyStep(step('first'));
    await applyStep(step('second'));

    await userEvent.click(screen.getByTestId('session-undo'));
    expect(screen.getByTestId('viewer-photo')).toHaveAttribute(
      'src',
      'blob:first.png',
    );
    await userEvent.click(screen.getByTestId('session-undo'));

    expect(screen.getByTestId('viewer-photo')).toHaveAttribute(
      'src',
      'https://example.test/b.webp',
    );
    expect(screen.getByTestId('session-undo')).toBeDisabled();
    expect(screen.getByTestId('session-save')).toBeDisabled();
  });

  it('stores every edit as one photo on Save, see-through where the last step was, then ends', async () => {
    const onEdit = vi.fn<
      (image: ImageEntry, photo: PhotoUpload) => Promise<boolean>
    >(async () => true);
    renderModal({ onEdit });
    await applyStep(step('first'));
    await applyStep(step('second'));

    await userEvent.click(screen.getByTestId('session-save'));

    expect(onEdit).toHaveBeenCalledOnce();
    const [image, upload] = onEdit.mock.calls[0];
    expect(image).toEqual(photo('b'));
    expect(upload.encoding).toBe('transparent');
    expect(upload.file.type).toBe('image/png');
    expect(await upload.file.text()).toBe('second');
    expect(panel()).toBeNull();
    expect(screen.getByTestId('next-image')).toBeInTheDocument();
  });

  it('shows it is saving and holds Undo, Cancel and Edit until the save is in', async () => {
    let finish!: (stored: boolean) => void;
    renderModal({
      onEdit: () =>
        new Promise<boolean>((resolve) => {
          finish = resolve;
        }),
    });
    await applyStep(step('first'));

    await userEvent.click(screen.getByTestId('session-save'));

    expect(screen.getByTestId('session-save')).toHaveAttribute(
      'aria-busy',
      'true',
    );
    expect(screen.getByTestId('session-save')).toBeDisabled();
    expect(screen.getByTestId('session-undo')).toBeDisabled();
    expect(screen.getByTestId('session-cancel')).toBeDisabled();
    expect(toggle()).toBeDisabled();
    await userEvent.keyboard('{Escape}');
    expect(panel()).not.toBeNull();
    await act(async () => finish(true));
    expect(panel()).toBeNull();
  });

  it('keeps every edit when the save failed, to try again', async () => {
    const onEdit = vi
      .fn<(image: ImageEntry, photo: PhotoUpload) => Promise<boolean>>()
      .mockImplementationOnce(async () => {
        // As a browser does once Save is disabled; jsdom leaves focus on it.
        (document.activeElement as HTMLElement).blur();
        return false;
      })
      .mockResolvedValueOnce(true);
    renderModal({ onEdit });
    await applyStep(step('first'));

    await userEvent.click(screen.getByTestId('session-save'));

    expect(screen.getByTestId('viewer-photo')).toHaveAttribute(
      'src',
      'blob:first.png',
    );
    expect(screen.getByTestId('session-undo')).toBeEnabled();
    expect(toggle()).toHaveFocus();

    await userEvent.click(screen.getByTestId('session-save'));

    expect(await onEdit.mock.calls[1][1].file.text()).toBe('first');
    expect(panel()).toBeNull();
  });

  it('cannot save while another change to the entry’s photos is on its way', async () => {
    const view = renderModal();
    await applyStep(step('first'));

    view.rerender({ busy: true });

    expect(screen.getByTestId('session-save')).toBeDisabled();
  });

  it('asks before Cancel throws edits away, and keeps them when told not to', async () => {
    const { onEdit } = renderModal();
    await applyStep(step('first'));

    await userEvent.click(screen.getByTestId('session-cancel'));
    expect(
      await screen.findByText('Discard your unsaved changes to this photo?'),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByTestId('confirm-cancel'));

    expect(panel()).not.toBeNull();
    expect(screen.getByTestId('session-save')).toBeEnabled();

    await userEvent.click(screen.getByTestId('session-cancel'));
    await userEvent.click(await screen.findByTestId('confirm-accept'));

    expect(panel()).toBeNull();
    expect(onEdit).not.toHaveBeenCalled();
    expect(screen.getByTestId('viewer-photo')).toHaveAttribute(
      'src',
      'https://example.test/b.webp',
    );
  });

  it('asks before Escape throws edits away', async () => {
    renderModal();
    await applyStep(step('first'));

    await userEvent.keyboard('{Escape}');
    await userEvent.click(await screen.findByTestId('confirm-accept'));

    expect(panel()).toBeNull();
    expect(toggle()).toHaveFocus();
  });

  it('asks before Close throws edits away, and closes only once told to', async () => {
    const { onClose, onEdit } = renderModal();
    await applyStep(step('first'));

    await userEvent.click(screen.getByTestId('close-image'));
    await userEvent.click(await screen.findByTestId('confirm-cancel'));
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.click(screen.getByTestId('close-image'));
    await userEvent.click(await screen.findByTestId('confirm-accept'));

    expect(onClose).toHaveBeenCalledOnce();
    expect(onEdit).not.toHaveBeenCalled();
  });

  it('closes an unchanged session’s viewer at once', async () => {
    const { onClose } = renderModal();
    await openEdits();

    await userEvent.click(screen.getByTestId('close-image'));

    expect(onClose).toHaveBeenCalledOnce();
    expect(screen.queryByTestId('confirm-accept')).not.toBeInTheDocument();
  });

  it('pages on no swipe and closes on no tap of the photo meanwhile', async () => {
    const { onIndexChange, onClose } = renderModal();
    await openEdits();
    const dialog = screen.getByTestId('image-viewer');

    fireEvent.touchStart(dialog, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(dialog, {
      changedTouches: [{ clientX: 50, clientY: 100 }],
    });
    await userEvent.click(screen.getByTestId('viewer-photo'));
    await userEvent.keyboard('{ArrowRight}');

    expect(onIndexChange).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });
});
