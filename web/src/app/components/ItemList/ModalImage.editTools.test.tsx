// @vitest-environment jsdom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { PhotoInspection } from '../../lib/photoRotation';
import {
  mountAppRoot,
  removeAppRoot,
} from '../CenteredModal/appRoot.test-support';
import { ToastWrapper } from '../providers.test-support';
import { ModalImage } from './ModalImage';
import type { ImageEntry } from './types';
import { openEdits } from './viewerTools.test-support';

const downloadImageObject = vi.hoisted(() => vi.fn());
vi.mock('../../data/images', () => ({ downloadImageObject }));
const inspectForRotation = vi.hoisted(() =>
  vi.fn<(file: Blob) => Promise<PhotoInspection>>(),
);
vi.mock('../../lib/photoRotation', () => ({ inspectForRotation }));

const photo = (name: string): ImageEntry => ({
  id: `id-${name}`,
  pathFull: `${name}.webp`,
  urlFull: `https://example.test/${name}.webp`,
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
    ...overrides,
  };
  const view = render(
    <ToastWrapper>
      <ModalImage {...props} />
    </ToastWrapper>,
  );
  return {
    ...props,
    rerender: (next: Partial<Parameters<typeof ModalImage>[0]>) =>
      view.rerender(
        <ToastWrapper>
          <ModalImage {...{ ...props, ...next }} />
        </ToastWrapper>,
      ),
  };
}

const toggle = () => screen.getByRole('button', { name: 'Edit photo' });
const group = () => screen.queryByRole('group', { name: 'Photo edits' });

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  mountAppRoot();
  downloadImageObject.mockReset();
  downloadImageObject.mockResolvedValue({
    data: new Blob(['stored']),
    error: null,
  });
  inspectForRotation.mockReset();
  inspectForRotation.mockResolvedValue({
    transparent: false,
    straightening: { kind: 'none' },
  });
});

afterEach(removeAppRoot);

describe('the Edit button', () => {
  it('starts closed, the edits hidden behind it', () => {
    renderModal();

    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(toggle()).not.toHaveAttribute('aria-controls');
    expect(group()).toBeNull();
    expect(screen.queryByTestId('rotate-image')).not.toBeInTheDocument();
  });

  it('opens the edits in order, leaving Delete and Make cover beside it', async () => {
    renderModal({ offerRemoveBackground: true });

    await openEdits();

    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    expect(toggle()).toHaveAttribute('aria-controls', group()!.id);
    expect(
      within(group()!)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual([
      'Remove background',
      'Crop to the item',
      'Crop by hand',
      'Rotate',
      'Adjust',
    ]);
    expect(
      within(group()!).queryByRole('button', { name: 'Delete image' }),
    ).toBeNull();
    expect(
      screen.getByRole('button', { name: 'Make cover' }),
    ).not.toBeDisabled();
  });

  it('offers neither model tool unless this browser opted in', async () => {
    renderModal();

    await openEdits();

    expect(
      within(group()!)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Crop by hand', 'Rotate', 'Adjust']);
  });

  it('closes them again on a second click', async () => {
    renderModal();
    await openEdits();

    await userEvent.click(toggle());

    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    expect(group()).toBeNull();
  });

  it('opens and closes from the keyboard', async () => {
    renderModal();
    toggle().focus();

    await userEvent.keyboard('{Enter}');
    expect(group()).not.toBeNull();
    await userEvent.keyboard(' ');
    expect(group()).toBeNull();
  });

  it('closes the edits on Escape, focus back on Edit, before a second Escape closes the viewer', async () => {
    const { onClose } = renderModal();
    await openEdits();
    within(group()!).getByRole('button', { name: 'Rotate' }).focus();

    await userEvent.keyboard('{Escape}');

    expect(group()).toBeNull();
    expect(toggle()).toHaveFocus();
    expect(onClose).not.toHaveBeenCalled();

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('pages with the arrow keys while the edits are open', async () => {
    const { onIndexChange } = renderModal();
    await openEdits();

    await userEvent.keyboard('{ArrowRight}');

    expect(onIndexChange).toHaveBeenCalledWith(0);
  });

  it('closes the edits once one starts, and keeps them closed after it ends', async () => {
    renderModal();
    await openEdits();

    await userEvent.click(screen.getByRole('button', { name: 'Rotate' }));
    await act(async () => {});

    expect(group()).toBeNull();
    expect(toggle()).toBeDisabled();
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');

    await userEvent.click(screen.getByTestId('rotation-cancel'));

    expect(toggle()).toBeEnabled();
    expect(group()).toBeNull();
  });

  it('closes the edits when the photo changes by Next or Previous', async () => {
    const view = renderModal();
    await openEdits();

    await userEvent.click(screen.getByRole('button', { name: 'Next image' }));
    view.rerender({ index: 0 });
    expect(group()).toBeNull();

    await openEdits();
    await userEvent.click(
      screen.getByRole('button', { name: 'Previous image' }),
    );
    view.rerender({ index: 1 });
    expect(group()).toBeNull();
  });

  it('shows the edits closed on another photo, as after a delete', async () => {
    const view = renderModal();
    await openEdits();

    view.rerender({ images: [photo('a')] });

    expect(group()).toBeNull();
  });

  it('opens closed after the viewer was closed', async () => {
    const view = renderModal();
    await openEdits();

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    view.rerender({ index: null });
    view.rerender({ index: 1 });

    expect(group()).toBeNull();
  });

  it('opens closed after a tap on the photo closed the viewer', async () => {
    const view = renderModal();
    await openEdits();

    await userEvent.click(screen.getByTestId('viewer-photo'));
    expect(view.onClose).toHaveBeenCalledOnce();
    view.rerender({ index: null });
    view.rerender({ index: 1 });

    expect(group()).toBeNull();
  });

  it('is not there for someone the collection is only shared with to view', () => {
    renderModal({ readOnly: true });

    expect(screen.queryByRole('button', { name: 'Edit photo' })).toBeNull();
  });
});
