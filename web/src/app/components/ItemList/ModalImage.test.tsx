// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ToastConfirmWrapper } from '../providers.test-support';
import {
  appRoot,
  mountAppRoot,
  removeAppRoot,
} from '../CenteredModal/appRoot.test-support';
import { useEscapeToClose } from '../CenteredModal/useEscapeToClose';
import { ModalImage } from './ModalImage';
import type { ImageEntry } from './types';

const photo = (name: string): ImageEntry => ({
  id: `id-${name}`,
  pathFull: `${name}.webp`,
  urlFull: `https://example.test/${name}.webp`,
});

function renderModal(
  overrides: Partial<Parameters<typeof ModalImage>[0]> = {},
) {
  const props = {
    images: [photo('a')],
    index: 0 as number | null,
    itemTitle: 'Blue Mauritius',
    onIndexChange: vi.fn(),
    onClose: vi.fn(),
    onDelete: vi.fn(),
    ...overrides,
  };
  const { rerender } = render(
    <ToastConfirmWrapper>
      <ModalImage {...props} />
    </ToastConfirmWrapper>,
  );
  return {
    ...props,
    rerender: (next: Partial<Parameters<typeof ModalImage>[0]>) =>
      rerender(
        <ToastConfirmWrapper>
          <ModalImage {...{ ...props, ...next }} />
        </ToastConfirmWrapper>,
      ),
  };
}

describe('ModalImage', () => {
  beforeEach(() => {
    window.localStorage.setItem('lang', 'en');
    window.localStorage.removeItem('photoBackdrop');
    mountAppRoot();
  });

  afterEach(removeAppRoot);

  it('renders nothing without an index', () => {
    renderModal({ index: null });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders nothing when images is empty', () => {
    renderModal({ images: [], index: 0 });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('renders the image in a modal dialog', () => {
    renderModal();
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    expect(screen.getByRole('img')).toBeInTheDocument();
  });

  it('names the photograph with the entry title and its position', () => {
    renderModal({ images: [photo('a'), photo('b')], index: 1 });
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Blue Mauritius, image 2',
    );
  });

  // Matches the grid: no credentials, so the browser never processes Cloudflare's public-suffix cookie.
  it('sets the photo on the chosen backdrop once it has loaded, and the next one only once it has too', () => {
    localStorage.setItem('photoBackdrop', 'white');
    const { rerender } = renderModal({ images: [photo('a'), photo('b')] });
    expect(screen.getByRole('img')).not.toHaveClass('bg-white');

    fireEvent.load(screen.getByRole('img'));
    expect(screen.getByRole('img')).toHaveClass('bg-white');

    rerender({ index: 1 });
    expect(screen.getByRole('img')).not.toHaveClass('bg-white');
  });

  it('lays nothing behind a loaded photo while the backdrop follows the theme', () => {
    renderModal();

    fireEvent.load(screen.getByRole('img'));

    expect(screen.getByRole('img')).not.toHaveClass('bg-black');
    expect(screen.getByRole('img')).not.toHaveClass('bg-white');
  });

  describe('fetching the next photo ahead', () => {
    let requested: string[] = [];
    beforeEach(() => {
      requested = [];
      vi.stubGlobal(
        'Image',
        class {
          set src(url: string) {
            requested.push(url);
          }
        },
      );
    });
    afterEach(() => vi.unstubAllGlobals());
    const three = [photo('a'), photo('b'), photo('c')];

    it('asks for it only once the shown one has loaded', () => {
      renderModal({ images: three });
      expect(requested).toEqual([]);

      fireEvent.load(screen.getByTestId('viewer-photo'));

      expect(requested).toEqual(['https://example.test/b.webp']);
    });

    it('goes on from the last photo to the first', () => {
      renderModal({ images: three, index: 2 });
      fireEvent.load(screen.getByTestId('viewer-photo'));
      expect(requested).toEqual(['https://example.test/a.webp']);
    });

    it('asks for nothing where there is only one', () => {
      renderModal();
      fireEvent.load(screen.getByTestId('viewer-photo'));
      expect(requested).toEqual([]);
    });
  });

  it('fetches the full-size image without credentials', () => {
    renderModal();
    expect(screen.getByRole('img')).toHaveAttribute('crossorigin', 'anonymous');
  });

  // The close button sits outside the image wrapper, so a tall photo cannot push it offscreen.
  it('keeps the close button outside the image wrapper so it cannot be pushed offscreen', () => {
    renderModal();
    const closeButton = screen.getByRole('button', { name: 'Close' });
    const image = screen.getByRole('img');
    expect(closeButton.contains(image)).toBe(false);
    expect(image.closest('button')).not.toBe(closeButton);
  });

  it('closes when the close button is used', async () => {
    const { onClose } = renderModal();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes on Escape', async () => {
    const { onClose } = renderModal();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledOnce();
  });

  // A near-miss on Previous/Next lands on the backdrop, which must not close the viewer.
  it('does not close on a backdrop click away from the image', async () => {
    const { onClose } = renderModal();
    await userEvent.click(screen.getByRole('dialog'));
    expect(onClose).not.toHaveBeenCalled();
  });

  // A stopPropagation on the photograph would make it the one spot that never dismisses the viewer.
  it('closes when the photograph itself is clicked', async () => {
    const { onClose } = renderModal();
    await userEvent.click(screen.getByRole('img'));
    expect(onClose).toHaveBeenCalled();
  });

  // aria-modal isn't honoured everywhere and the Tab trap doesn't constrain a virtual cursor.
  it('makes the app root inert while open', () => {
    renderModal();
    expect(appRoot().inert).toBe(true);
  });

  it('restores the app root once the image closes', () => {
    const { rerender } = renderModal();
    expect(appRoot().inert).toBe(true);

    rerender({ index: null });
    expect(appRoot().inert).toBeFalsy();
  });

  describe('removing the background of the current photograph', () => {
    it('is not offered to a viewer of a shared collection', () => {
      renderModal({ offerRemoveBackground: true, readOnly: true });
      expect(screen.queryByRole('button', { name: 'Edit photo' })).toBeNull();
      expect(
        screen.queryByRole('button', { name: 'Remove background' }),
      ).toBeNull();
    });

    it('waits while the entry is busy', () => {
      renderModal({ offerRemoveBackground: true, busy: true });
      expect(screen.getByRole('button', { name: 'Edit photo' })).toBeDisabled();
    });
  });

  // A photograph past the strip's limit has no Plate, so the viewer is its only delete control.
  describe('deleting the current photograph', () => {
    it('passes the photograph currently shown to onDelete', async () => {
      const { onDelete } = renderModal({
        images: [photo('a'), photo('b')],
        index: 1,
      });
      await userEvent.click(
        screen.getByRole('button', { name: 'Delete image' }),
      );
      expect(onDelete).toHaveBeenCalledWith(photo('b'));
    });

    it('disables delete while the entry is busy', () => {
      renderModal({ busy: true });
      expect(
        screen.getByRole('button', { name: 'Delete image' }),
      ).toBeDisabled();
    });

    it('does not close the modal when delete is clicked', async () => {
      const { onClose } = renderModal();
      await userEvent.click(
        screen.getByRole('button', { name: 'Delete image' }),
      );
      expect(onClose).not.toHaveBeenCalled();
    });

    // Deleting shrinks `images` under the same index; unclamped, the modal would go blank.
    it('falls back to the new last photograph when the last one is deleted', () => {
      const { rerender } = renderModal({
        images: [photo('a'), photo('b')],
        index: 1,
      });
      expect(screen.getByRole('img')).toHaveAccessibleName(
        'Blue Mauritius, image 2',
      );

      rerender({ images: [photo('a')], index: 1 });
      expect(screen.getByRole('img')).toHaveAccessibleName(
        'Blue Mauritius, image 1',
      );
    });
  });

  // A single photograph has nowhere to navigate to, so the controls would be dead chrome.
  describe('with a single photograph', () => {
    it('shows no previous/next controls', () => {
      renderModal({ images: [photo('a')], index: 0 });
      expect(
        screen.queryByRole('button', { name: 'Previous image' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Next image' }),
      ).not.toBeInTheDocument();
    });

    it('ignores the arrow keys', async () => {
      const { onIndexChange } = renderModal({ images: [photo('a')], index: 0 });
      await userEvent.keyboard('{ArrowRight}');
      await userEvent.keyboard('{ArrowLeft}');
      expect(onIndexChange).not.toHaveBeenCalled();
    });
  });

  // A single photograph has nothing to swipe to.
  it('ignores a swipe when there is only one photograph', () => {
    const { onIndexChange } = renderModal({ images: [photo('a')], index: 0 });
    const dialog = screen.getByRole('dialog');
    fireEvent.touchStart(dialog, { touches: [{ clientX: 200, clientY: 100 }] });
    fireEvent.touchEnd(dialog, {
      changedTouches: [{ clientX: 100, clientY: 100 }],
    });
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('shows it is loading a photograph whose signature is still on its way', () => {
    renderModal({ images: [{ id: 'id-z', pathFull: 'z.webp' }] });

    expect(
      screen.getByRole('status', { name: 'Loading…' }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  // Every photograph, including ones past the strip's limit, is one click or keypress away.
  describe('navigating a multi-photograph entry', () => {
    const images = [photo('a'), photo('b'), photo('c')];

    it('shows a position counter', () => {
      renderModal({ images, index: 1 });
      expect(screen.getByText('2 / 3')).toBeInTheDocument();
    });

    // Hidden on touch screens, the buttons would leave swiping as the only way to page.
    it('keeps the previous/next buttons visible regardless of pointer type', () => {
      renderModal({ images, index: 1 });
      const previous = screen.getByRole('button', { name: 'Previous image' });
      const next = screen.getByRole('button', { name: 'Next image' });
      expect(previous.className).not.toMatch(/hidden|hover:hover/);
      expect(next.className).not.toMatch(/hidden|hover:hover/);
    });

    it('advances to the next photograph', async () => {
      const { onIndexChange } = renderModal({ images, index: 0 });
      await userEvent.click(screen.getByRole('button', { name: 'Next image' }));
      expect(onIndexChange).toHaveBeenCalledWith(1);
    });

    it('cycles from the last photograph back to the first', async () => {
      const { onIndexChange } = renderModal({ images, index: 2 });
      await userEvent.click(screen.getByRole('button', { name: 'Next image' }));
      expect(onIndexChange).toHaveBeenCalledWith(0);
    });

    it('goes back to the previous photograph', async () => {
      const { onIndexChange } = renderModal({ images, index: 1 });
      await userEvent.click(
        screen.getByRole('button', { name: 'Previous image' }),
      );
      expect(onIndexChange).toHaveBeenCalledWith(0);
    });

    it('cycles from the first photograph back to the last', async () => {
      const { onIndexChange } = renderModal({ images, index: 0 });
      await userEvent.click(
        screen.getByRole('button', { name: 'Previous image' }),
      );
      expect(onIndexChange).toHaveBeenCalledWith(2);
    });

    it('does not close the modal when navigating', async () => {
      const { onClose } = renderModal({ images, index: 0 });
      await userEvent.click(screen.getByRole('button', { name: 'Next image' }));
      expect(onClose).not.toHaveBeenCalled();
    });

    it('ignores a key that is not an arrow', async () => {
      const { onIndexChange } = renderModal({ images, index: 0 });
      await userEvent.keyboard('a');
      expect(onIndexChange).not.toHaveBeenCalled();
    });

    // A keystroke another listener already claimed must not also page the carousel.
    it('does not navigate on an arrow key another handler already claimed', () => {
      const { onIndexChange } = renderModal({ images, index: 0 });
      const event = new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        bubbles: true,
        cancelable: true,
      });
      event.preventDefault();
      window.dispatchEvent(event);

      expect(onIndexChange).not.toHaveBeenCalled();
    });

    it('advances on ArrowRight', async () => {
      const { onIndexChange } = renderModal({ images, index: 0 });
      await userEvent.keyboard('{ArrowRight}');
      expect(onIndexChange).toHaveBeenCalledWith(1);
    });

    it('goes back on ArrowLeft', async () => {
      const { onIndexChange } = renderModal({ images, index: 1 });
      await userEvent.keyboard('{ArrowLeft}');
      expect(onIndexChange).toHaveBeenCalledWith(0);
    });

    // Nothing but the viewer renders a photograph past the strip's limit.
    it('reaches a photograph beyond the strip limit by index alone', () => {
      const many = [
        photo('a'),
        photo('b'),
        photo('c'),
        photo('d'),
        photo('e'),
        photo('f'),
      ];
      renderModal({ images: many, index: 5 });
      expect(screen.getByRole('img')).toHaveAccessibleName(
        'Blue Mauritius, image 6',
      );
    });

    // A confirm raised from the viewer (Delete) owns the keyboard until it closes.
    describe('beneath a dialog stacked above it', () => {
      function DialogAbove({ onClose }: { onClose: () => void }) {
        useEscapeToClose(true, onClose);
        return null;
      }

      it('leaves Escape to that dialog and stays open', async () => {
        const { onClose } = renderModal({ images, index: 0 });
        const onCloseAbove = vi.fn();
        render(<DialogAbove onClose={onCloseAbove} />);

        await userEvent.keyboard('{Escape}');
        expect(onCloseAbove).toHaveBeenCalledOnce();
        expect(onClose).not.toHaveBeenCalled();
      });

      it('does not page on the arrow keys', async () => {
        const { onIndexChange } = renderModal({ images, index: 0 });
        render(<DialogAbove onClose={vi.fn()} />);

        await userEvent.keyboard('{ArrowRight}');
        await userEvent.keyboard('{ArrowLeft}');
        expect(onIndexChange).not.toHaveBeenCalled();
      });
    });

    // The touch equivalent of Previous/Next, which cover content on a narrow phone screen.
    describe('swiping', () => {
      function swipe(
        from: { x: number; y: number },
        to: { x: number; y: number },
      ) {
        const dialog = screen.getByRole('dialog');
        fireEvent.touchStart(dialog, {
          touches: [{ clientX: from.x, clientY: from.y }],
        });
        fireEvent.touchEnd(dialog, {
          changedTouches: [{ clientX: to.x, clientY: to.y }],
        });
      }

      it('advances on a leftward swipe', () => {
        const { onIndexChange } = renderModal({ images, index: 0 });
        swipe({ x: 200, y: 100 }, { x: 100, y: 100 });
        expect(onIndexChange).toHaveBeenCalledWith(1);
      });

      it('goes back on a rightward swipe', () => {
        const { onIndexChange } = renderModal({ images, index: 1 });
        swipe({ x: 100, y: 100 }, { x: 200, y: 100 });
        expect(onIndexChange).toHaveBeenCalledWith(0);
      });

      it('ignores a drag shorter than the threshold', () => {
        const { onIndexChange } = renderModal({ images, index: 0 });
        swipe({ x: 100, y: 100 }, { x: 90, y: 100 });
        expect(onIndexChange).not.toHaveBeenCalled();
      });

      it('ignores a mostly-vertical drag, so it does not steal a scroll or a pinch', () => {
        const { onIndexChange } = renderModal({ images, index: 0 });
        swipe({ x: 100, y: 100 }, { x: 120, y: 300 });
        expect(onIndexChange).not.toHaveBeenCalled();
      });

      it('does not close the modal on a swipe', () => {
        const { onClose } = renderModal({ images, index: 0 });
        swipe({ x: 200, y: 100 }, { x: 100, y: 100 });
        expect(onClose).not.toHaveBeenCalled();
      });

      // A real swipe ends in a synthetic click; unsuppressed, it would dismiss the photograph just paged to.
      it('does not close on the synthetic click that follows a swipe', () => {
        const { onClose } = renderModal({ images, index: 0 });
        swipe({ x: 200, y: 100 }, { x: 100, y: 100 });
        fireEvent.click(screen.getByRole('img'));
        expect(onClose).not.toHaveBeenCalled();
      });

      it('tolerates a touchstart with no touch point', () => {
        const { onIndexChange } = renderModal({ images, index: 0 });
        const dialog = screen.getByRole('dialog');
        expect(() =>
          fireEvent.touchStart(dialog, { touches: [] }),
        ).not.toThrow();
        fireEvent.touchEnd(dialog, {
          changedTouches: [{ clientX: 100, clientY: 100 }],
        });
        expect(onIndexChange).not.toHaveBeenCalled();
      });

      it('tolerates a touchend with no touch point', () => {
        const { onIndexChange } = renderModal({ images, index: 0 });
        const dialog = screen.getByRole('dialog');
        fireEvent.touchStart(dialog, {
          touches: [{ clientX: 200, clientY: 100 }],
        });
        expect(() =>
          fireEvent.touchEnd(dialog, { changedTouches: [] }),
        ).not.toThrow();
        expect(onIndexChange).not.toHaveBeenCalled();
      });
    });
  });

  describe('making the shown photo the cover', () => {
    const three = [photo('a'), photo('b'), photo('c')];

    it('is offered on every photo but the cover, the first', () => {
      const { rerender } = renderModal({ images: three, index: 0 });
      expect(screen.queryByTestId('make-cover')).not.toBeInTheDocument();

      rerender({ images: three, index: 2 });
      expect(screen.getByRole('button', { name: 'Make cover' })).toBeEnabled();
    });

    it('passes the photograph shown on', async () => {
      const onMakeCover = vi.fn();
      renderModal({ images: three, index: 1, onMakeCover });

      await userEvent.click(screen.getByTestId('make-cover'));

      expect(onMakeCover).toHaveBeenCalledExactlyOnceWith(photo('b'));
    });

    it('is not offered to a viewer of a shared collection', () => {
      renderModal({ images: three, index: 1, readOnly: true });
      expect(screen.queryByTestId('make-cover')).not.toBeInTheDocument();
    });

    it('waits while the entry is busy', () => {
      renderModal({ images: three, index: 1, busy: true });
      expect(screen.getByTestId('make-cover')).toBeDisabled();
    });

    it('does nothing without a handler, by default', async () => {
      renderModal({ images: three, index: 1 });
      await userEvent.click(screen.getByTestId('make-cover'));
      expect(screen.getByTestId('image-viewer')).toBeInTheDocument();
    });
  });
});
