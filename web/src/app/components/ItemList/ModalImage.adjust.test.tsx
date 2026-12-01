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
import { ToastWrapper } from '../providers.test-support';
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
const source = new Blob(['stored'], { type: 'image/webp' });
const adjusted: PhotoUpload = {
  file: new File(['png'], 'adjusted.png', { type: 'image/png' }),
  encoding: 'transparent',
};

function renderModal(
  overrides: Partial<Parameters<typeof ModalImage>[0]> = {},
) {
  const props = {
    images: [photo('a'), photo('b')],
    index: 0 as number | null,
    itemTitle: 'Blue Mauritius',
    onIndexChange: vi.fn(),
    onClose: vi.fn(),
    onDelete: vi.fn(),
    onEdit: vi.fn(async () => {}),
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

/** The shown photo, loaded at a stored size of 1000 × 750. */
function loadPhoto() {
  const shown = screen.getByTestId('viewer-photo');
  Object.defineProperties(shown, {
    naturalWidth: { configurable: true, value: 1000 },
    naturalHeight: { configurable: true, value: 750 },
  });
  fireEvent.load(shown);
}

async function startAdjusting() {
  await openEdits();
  await userEvent.click(screen.getByRole('button', { name: 'Adjust' }));
}

const panel = () => screen.getByRole('group', { name: 'Adjust photo' });
const slider = (name: string) => within(panel()).getByRole('slider', { name });
const slide = (name: string, value: number) =>
  fireEvent.change(slider(name), { target: { value: String(value) } });

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
  window.localStorage.removeItem('photoBackdrop');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  mountAppRoot();
  downloadImageObject.mockReset();
  downloadImageObject.mockResolvedValue({ data: source, error: null });
  adjustPhoto.mockReset();
  adjustPhoto.mockResolvedValue(adjusted);
});

afterEach(() => {
  removeAppRoot();
  vi.restoreAllMocks();
});

describe('adjusting the shown photo', () => {
  it('opens three sliders at the photo as it is, in place of Previous and Next, with nothing to save or reset', async () => {
    renderModal();
    await startAdjusting();

    for (const name of ['Brightness', 'Contrast', 'Saturation']) {
      expect(slider(name)).toHaveValue('100');
      expect(slider(name)).toHaveAttribute('aria-valuetext', '100%');
    }
    expect(slider('Brightness')).toHaveAttribute('min', '50');
    expect(slider('Brightness')).toHaveAttribute('max', '150');
    expect(slider('Saturation')).toHaveAttribute('min', '0');
    expect(slider('Saturation')).toHaveAttribute('max', '200');
    expect(screen.getByTestId('adjust-save')).toBeDisabled();
    expect(screen.getByTestId('adjust-reset')).toBeDisabled();
    expect(screen.getByTestId('adjust-cancel')).toBeEnabled();
    expect(screen.queryByTestId('next-image')).not.toBeInTheDocument();
    expect(screen.getByTestId('edit-photo')).toBeDisabled();
  });

  it('previews the sliders live on the photo, the backdrop left unfiltered', async () => {
    window.localStorage.setItem('photoBackdrop', 'black');
    renderModal();
    loadPhoto();
    await startAdjusting();

    slide('Brightness', 120);
    slide('Saturation', 0);

    expect(screen.getByTestId('viewer-photo')).toHaveStyle({
      filter: 'brightness(120%) contrast(100%) saturate(0%)',
    });
    const frame = screen.getByTestId('adjust-preview');
    expect(frame).toHaveClass('bg-black');
    expect(frame.style.aspectRatio).toBe('1000 / 750');
    expect(screen.getByTestId('viewer-photo')).not.toHaveClass('bg-black');
    expect(screen.getByTestId('adjust-brightness-value')).toHaveTextContent(
      '120%',
    );
  });

  it('previews nothing until the photo has loaded', async () => {
    renderModal();
    await startAdjusting();
    slide('Contrast', 80);

    expect(screen.queryByTestId('adjust-preview')).not.toBeInTheDocument();
    expect(screen.getByTestId('viewer-photo').style.filter).toBe('');
  });

  it('resets every slider, leaving nothing to save', async () => {
    renderModal();
    await startAdjusting();
    slide('Contrast', 80);

    await userEvent.click(screen.getByTestId('adjust-reset'));

    expect(slider('Contrast')).toHaveValue('100');
    expect(screen.getByTestId('adjust-save')).toBeDisabled();
  });

  it('saves the stored photo with the sliders baked in, then closes', async () => {
    const { onEdit } = renderModal({ index: 1 });
    await startAdjusting();
    slide('Brightness', 130);
    slide('Contrast', 90);

    await userEvent.click(screen.getByTestId('adjust-save'));

    expect(downloadImageObject).toHaveBeenCalledWith('b.webp');
    expect(adjustPhoto).toHaveBeenCalledWith(source, {
      brightness: 130,
      contrast: 90,
      saturation: 100,
    });
    expect(onEdit).toHaveBeenCalledExactlyOnceWith(photo('b'), adjusted);
    expect(screen.queryByTestId('adjust-controls')).not.toBeInTheDocument();
  });

  it('saves to nothing without a handler, by default, and closes', async () => {
    renderModal({ onEdit: undefined });
    await startAdjusting();
    slide('Brightness', 130);

    await userEvent.click(screen.getByTestId('adjust-save'));

    expect(screen.queryByTestId('adjust-controls')).not.toBeInTheDocument();
  });

  it('shows it is saving and holds every slider and Cancel until the save is in', async () => {
    let finish!: () => void;
    renderModal({
      onEdit: () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    });
    await startAdjusting();
    slide('Saturation', 150);

    await userEvent.click(screen.getByTestId('adjust-save'));

    const save = screen.getByTestId('adjust-save');
    expect(save).toHaveAttribute('aria-busy', 'true');
    expect(save).toBeDisabled();
    expect(slider('Saturation')).toBeDisabled();
    expect(screen.getByTestId('adjust-reset')).toBeDisabled();
    expect(screen.getByTestId('adjust-cancel')).toBeDisabled();
    await act(async () => finish());
    expect(screen.queryByTestId('adjust-controls')).not.toBeInTheDocument();
  });

  it('cannot save or slide while another change to the entry’s photos is on its way', async () => {
    const view = renderModal();
    await startAdjusting();
    slide('Brightness', 130);

    view.rerender({ busy: true });

    expect(screen.getByTestId('adjust-save')).toBeDisabled();
    expect(slider('Brightness')).toBeDisabled();
    expect(screen.getByTestId('adjust-reset')).toBeDisabled();
    expect(screen.getByTestId('adjust-cancel')).toBeEnabled();
  });

  it('changes nothing on Cancel', async () => {
    const { onEdit, onClose } = renderModal();
    await startAdjusting();
    slide('Brightness', 130);

    await userEvent.click(screen.getByTestId('adjust-cancel'));

    expect(screen.queryByTestId('adjust-controls')).not.toBeInTheDocument();
    expect(onEdit).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('cancels on Escape and leaves the viewer open; the arrows page nothing meanwhile', async () => {
    const { onClose, onIndexChange } = renderModal();
    await startAdjusting();

    await userEvent.keyboard('{ArrowRight}');
    expect(onIndexChange).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByTestId('adjust-controls')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('drops the adjustment when the viewer is closed', async () => {
    const view = renderModal();
    await startAdjusting();
    slide('Brightness', 130);

    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    view.rerender({ index: null });
    view.rerender({ index: 0 });

    expect(screen.queryByTestId('adjust-controls')).not.toBeInTheDocument();
  });

  it('shows no adjustment for a photo it was not started on', async () => {
    const view = renderModal();
    loadPhoto();
    await startAdjusting();
    slide('Brightness', 130);

    view.rerender({ images: [photo('b')] });

    expect(screen.queryByTestId('adjust-controls')).not.toBeInTheDocument();
    expect(screen.getByTestId('viewer-photo').style.filter).toBe('');
  });

  it('says the percentages the German way in German', async () => {
    window.localStorage.setItem('lang', 'de');
    renderModal();
    await openEdits();
    await userEvent.click(screen.getByRole('button', { name: 'Anpassen' }));

    expect(screen.getByRole('slider', { name: 'Helligkeit' })).toHaveAttribute(
      'aria-valuetext',
      '100 %',
    );
  });
});
