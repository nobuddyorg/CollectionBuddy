// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { ItemCard, itemCardPropsAreEqual } from './ItemCard';
import { item } from './item.test-support';
import type { ImageEntry, ItemLite } from './types';

const ITEM = item('1', { title: 'Item' });

function renderCard(
  overrides: Partial<ItemLite> = {},
  props: Partial<Parameters<typeof ItemCard>[0]> = {},
) {
  const handlers = {
    onUpload: vi.fn(),
    onEditItem: vi.fn(),
    onDeleteItem: vi.fn(),
    onDeleteImage: vi.fn(),
    onSelectTag: vi.fn(),
    onOpenModal: vi.fn(),
  };
  render(
    <I18nProvider>
      <ItemCard
        item={{ ...ITEM, ...overrides }}
        images={[]}
        {...handlers}
        {...props}
      />
    </I18nProvider>,
  );
  return handlers;
}

describe('ItemCard', () => {
  beforeEach(() => {
    // Pins the locale so the labels don't depend on jsdom's navigator.language default.
    window.localStorage.setItem('lang', 'en');
  });

  it('always shows the title', () => {
    renderCard({ title: 'Blue Mauritius' });
    expect(
      screen.getByRole('heading', { name: 'Blue Mauritius' }),
    ).toBeVisible();
  });

  it('omits description, place and tags when the item has none', () => {
    renderCard({ description: null, place: null, tags: [] });
    expect(screen.queryByText('A reproduction.')).not.toBeInTheDocument();
    expect(screen.queryByText('Port Louis')).not.toBeInTheDocument();
    expect(screen.queryByText('rare')).not.toBeInTheDocument();
  });

  it('shows the description, place and tags when present', () => {
    renderCard({
      description: 'A reproduction.',
      place: 'Port Louis',
      tags: ['rare', 'philately'],
    });
    expect(screen.getByText('A reproduction.')).toBeVisible();
    expect(screen.getByText('Port Louis')).toBeVisible();
    expect(screen.getByText('rare')).toBeVisible();
    expect(screen.getByText('philately')).toBeVisible();
  });

  it('narrows the list to a tag when its chip is pressed, on a read-only card too', async () => {
    const { onSelectTag } = renderCard(
      { tags: ['rare', 'philately'] },
      { readOnly: true },
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Show entries tagged philately' }),
    );

    expect(onSelectTag).toHaveBeenCalledExactlyOnceWith('philately');
  });

  // The entry's actions share the card with each photograph's own delete control.
  it('names the entry-level delete so it cannot be read as the image one', () => {
    renderCard();
    expect(
      screen.getByRole('button', { name: 'Delete entry' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Delete photo' }),
    ).not.toBeInTheDocument();
  });

  it('exposes edit and add-image actions with labels', () => {
    renderCard();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeVisible();
    expect(screen.getByText('Add photo')).toBeVisible();
  });

  it('calls the edit and delete handlers', async () => {
    const handlers = renderCard();
    await userEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(handlers.onEditItem).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: 'Delete entry' }));
    expect(handlers.onDeleteItem).toHaveBeenCalledOnce();
  });

  it('leads an unphotographed entry with an empty mount', () => {
    renderCard();
    expect(screen.getByText('No photos')).toBeVisible();
  });

  it('keeps the same action row whether or not the entry has photos', () => {
    renderCard();
    // The mount's own button, plus the row control.
    expect(screen.getByText('Add photo')).toBeVisible();
    expect(screen.getByTitle('Add photo')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Delete entry' })).toBeVisible();
  });

  it('offers the row control alone once the entry has a photo', () => {
    renderCard({}, { images: [{ id: 'a', pathFull: 'a', urlFull: 'a.jpg' }] });
    // The caption, and the row control living in it, wait for the hero plate to settle.
    fireEvent.load(screen.getByRole('img'));
    expect(screen.getByTitle('Add photo')).toBeInTheDocument();
    expect(screen.queryByText('Add photo')).not.toBeInTheDocument();
  });

  // The mount is the resolved empty state; shown while signing is in flight it would flash "no images".
  it('waits for the image listing before declaring an entry empty', () => {
    renderCard({}, { imagesLoading: true });
    expect(screen.queryByText('No photos')).not.toBeInTheDocument();
  });

  it('holds a frame for a photograph that is still being uploaded', () => {
    renderCard({}, { pendingUploads: 1 });
    expect(
      screen.getByRole('status', { name: 'Uploading photo…' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('No photos')).not.toBeInTheDocument();
  });

  it('holds the caption back until the hero photograph has settled', () => {
    renderCard({}, { images: [{ id: 'a', pathFull: 'a', urlFull: 'a.jpg' }] });
    expect(
      screen.queryByRole('heading', { name: 'Item' }),
    ).not.toBeInTheDocument();
    fireEvent.load(screen.getByRole('img'));
    expect(screen.getByRole('heading', { name: 'Item' })).toBeVisible();
  });

  it('shows the caption straight away when a photograph fails to load', () => {
    renderCard({}, { images: [{ id: 'a', pathFull: 'a', urlFull: 'a.jpg' }] });
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByRole('heading', { name: 'Item' })).toBeVisible();
  });

  it('keeps the photographs it already has while another uploads', () => {
    renderCard(
      {},
      {
        images: [{ id: 'a', pathFull: 'a', urlFull: 'a.jpg' }],
        pendingUploads: 1,
      },
    );
    expect(screen.getByRole('img')).toBeInTheDocument();
    expect(
      screen.getByRole('status', { name: 'Uploading photo…' }),
    ).toBeInTheDocument();
  });

  // A `display: none` file input leaves the tab order, so the inputs are only visually hidden.
  it('keeps the add-image controls reachable by keyboard', async () => {
    renderCard();
    const inputs = screen.getAllByTestId('upload-photo');
    await userEvent.tab();
    expect(inputs).toContain(document.activeElement);
    await userEvent.tab();
    expect(inputs).toContain(document.activeElement);
  });

  it('disables the file input while an upload is in flight', () => {
    renderCard({}, { pendingUploads: 1 });
    for (const input of screen.getAllByTestId('upload-photo'))
      expect(input).toBeDisabled();
  });
});

describe('itemCardPropsAreEqual', () => {
  const images: ImageEntry[] = [
    { id: 'a', pathFull: 'u/1/a.webp', urlFull: 'a.jpg' },
  ];

  function baseProps(overrides: Partial<Parameters<typeof ItemCard>[0]> = {}) {
    return {
      item: ITEM,
      images,
      onUpload: vi.fn(),
      onEditItem: vi.fn(),
      onDeleteItem: vi.fn(),
      onDeleteImage: vi.fn(),
      onSelectTag: vi.fn(),
      onOpenModal: vi.fn(),
      ...overrides,
    };
  }

  it('treats a different item reference as unequal', () => {
    const previous = baseProps();
    const next = baseProps({ item: { ...ITEM } });
    expect(itemCardPropsAreEqual(previous, next)).toBe(false);
  });

  it('treats another pair layout as unequal, so a new choice reaches the card', () => {
    const previous = baseProps({ pairLayout: 'square' });
    const next = baseProps({ pairLayout: 'whole' });
    expect(itemCardPropsAreEqual(previous, next)).toBe(false);
  });

  it('ignores handler identity changes', () => {
    const previous = baseProps();
    const next = baseProps({ onUpload: vi.fn(), onDeleteImage: vi.fn() });
    expect(itemCardPropsAreEqual(previous, next)).toBe(true);
  });
});

describe('ItemCard drag-and-drop upload', () => {
  beforeEach(() => {
    // Pins the locale so the labels don't depend on jsdom's navigator.language default.
    window.localStorage.setItem('lang', 'en');
  });

  it('hands a dropped file to onUpload', () => {
    const handlers = renderCard();
    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    const card = screen.getByTestId('item-card');
    fireEvent.drop(card, { dataTransfer: { files: [file] } });
    expect(handlers.onUpload).toHaveBeenCalledWith([file]);
  });

  it('hands every dropped file to onUpload, in drop order', () => {
    const handlers = renderCard();
    const first = new File(['1'], 'a.png', { type: 'image/png' });
    const second = new File(['2'], 'b.png', { type: 'image/png' });
    fireEvent.drop(screen.getByTestId('item-card'), {
      dataTransfer: { files: [first, second] },
    });
    expect(handlers.onUpload).toHaveBeenCalledExactlyOnceWith([first, second]);
  });

  it('ignores a drop that carries no files', () => {
    const handlers = renderCard();
    fireEvent.drop(screen.getByTestId('item-card'), {
      dataTransfer: { files: [] },
    });
    expect(handlers.onUpload).not.toHaveBeenCalled();
  });

  it('highlights the card while a file is dragged over it', () => {
    renderCard();
    const card = screen.getByTestId('item-card');
    fireEvent.dragEnter(card);
    expect(card.className).toMatch(/outline-foreground/);
    fireEvent.dragLeave(card);
    expect(card.className).not.toMatch(/outline-foreground/);
  });

  // A toggle on either event would drop the highlight as the drag crosses into a child element.
  it('keeps the highlight while the drag crosses a child element', () => {
    renderCard();
    const card = screen.getByTestId('item-card');
    fireEvent.dragEnter(card); // enters the card
    fireEvent.dragEnter(card); // enters a child within it
    fireEvent.dragLeave(card); // leaves that child, still over the card
    expect(card.className).toMatch(/outline-foreground/);
    fireEvent.dragLeave(card); // leaves the card itself
    expect(card.className).not.toMatch(/outline-foreground/);
  });

  it('does not highlight the card while an upload is in flight', () => {
    renderCard({}, { pendingUploads: 1 });
    const card = screen.getByTestId('item-card');
    fireEvent.dragEnter(card);
    expect(card.className).not.toMatch(/outline-foreground/);
  });

  it('does not highlight a read-only (shared) card', () => {
    renderCard({}, { readOnly: true });
    const card = screen.getByTestId('item-card');
    fireEvent.dragEnter(card);
    expect(card.className).not.toMatch(/outline-foreground/);
  });

  // A drop is allowed only if something cancels dragover; fireEvent's return value reports that.
  it('marks the card a valid drop target while dragging over it', () => {
    renderCard();
    const card = screen.getByTestId('item-card');
    expect(fireEvent.dragOver(card)).toBe(false);
  });

  it('refuses to become a drop target while an upload is in flight', () => {
    renderCard({}, { pendingUploads: 1 });
    const card = screen.getByTestId('item-card');
    expect(fireEvent.dragOver(card)).toBe(true);
  });

  it('refuses to become a drop target on a read-only (shared) card', () => {
    renderCard({}, { readOnly: true });
    const card = screen.getByTestId('item-card');
    expect(fireEvent.dragOver(card)).toBe(true);
  });

  it('leaves drag-leave alone while an upload is in flight', () => {
    renderCard({}, { pendingUploads: 1 });
    const card = screen.getByTestId('item-card');
    expect(fireEvent.dragLeave(card)).toBe(true);
  });

  it('leaves drag-leave alone on a read-only (shared) card', () => {
    renderCard({}, { readOnly: true });
    const card = screen.getByTestId('item-card');
    expect(fireEvent.dragLeave(card)).toBe(true);
  });

  it('ignores a drop while an upload is in flight', () => {
    const handlers = renderCard({}, { pendingUploads: 1 });
    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    const card = screen.getByTestId('item-card');
    fireEvent.drop(card, { dataTransfer: { files: [file] } });
    expect(handlers.onUpload).not.toHaveBeenCalled();
  });

  it('ignores a drop on a read-only (shared) card', () => {
    const handlers = renderCard({}, { readOnly: true });
    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    const card = screen.getByTestId('item-card');
    fireEvent.drop(card, { dataTransfer: { files: [file] } });
    expect(handlers.onUpload).not.toHaveBeenCalled();
  });
});
