// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { ToastProvider } from '../Toast/ToastProvider';
import { createItemsInCategory } from '../../data/items';
import ItemCreate from './index';

vi.mock('../../data/items', () => ({
  createItemsInCategory: vi.fn(),
}));

vi.mock('../../data/tags', () => ({
  listCategoryTags: vi.fn().mockResolvedValue({ data: [], error: null }),
}));

function renderCreate(onCreated = vi.fn(), onDirtyChange = vi.fn()) {
  render(
    <I18nProvider>
      <ToastProvider>
        <ItemCreate
          categoryId="cat-1"
          categoryName="Coins"
          photos={[]}
          onPhotosChange={vi.fn()}
          onCreated={onCreated}
          onCancel={vi.fn()}
          onDirtyChange={onDirtyChange}
        />
      </ToastProvider>
    </I18nProvider>,
  );
  return { onCreated, onDirtyChange };
}

describe('ItemCreate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    window.localStorage.setItem('lang', 'en');
  });

  it('renders a blank form the user can fill in', async () => {
    renderCreate();
    expect(await screen.findByTestId('item-title')).toHaveValue('');
  });

  it('creates the item and resets the form on success', async () => {
    vi.mocked(createItemsInCategory).mockResolvedValue({
      data: null,
      error: null,
    } as never);
    const user = userEvent.setup();
    const { onCreated } = renderCreate();

    const title = await screen.findByTestId('item-title');
    await user.type(title, 'Roman coin');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(createItemsInCategory).toHaveBeenCalledWith('cat-1', [
      expect.objectContaining({ title: 'Roman coin' }),
    ]);
    expect(onCreated).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('item-title')).toHaveValue('');
  });

  it('leaves the form untouched when creation fails', async () => {
    vi.mocked(createItemsInCategory).mockResolvedValue({
      data: null,
      error: new Error('boom'),
    } as never);
    const user = userEvent.setup();
    const { onCreated } = renderCreate();

    const title = await screen.findByTestId('item-title');
    await user.type(title, 'Roman coin');
    await user.click(screen.getByRole('button', { name: 'Save' }));

    expect(onCreated).not.toHaveBeenCalled();
    expect(screen.getByTestId('item-title')).toHaveValue('Roman coin');
  });

  it('forwards dirty-state changes from the form', async () => {
    const user = userEvent.setup();
    const { onDirtyChange } = renderCreate();
    onDirtyChange.mockClear();

    await user.type(await screen.findByTestId('item-title'), 'x');

    expect(onDirtyChange).toHaveBeenLastCalledWith(true);
  });
});
