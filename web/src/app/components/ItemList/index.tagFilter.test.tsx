// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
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

/** The tag the last render asked useItems to narrow the list to. */
const tagAsked = () =>
  (useItemsMock.mock.calls.at(-1)?.[3] as { tag: string }).tag;

// The first card's chip: several cards can carry the same tag.
const pressTag = (tag: string) =>
  userEvent.click(
    screen.getAllByRole('button', { name: `Show entries tagged ${tag}` })[0],
  );

beforeEach(() => {
  resetHookMocks({ useItemsMock, useItemImagesMock, useItemMutationsMock });
  useItemsMock.mockReturnValue(
    itemsState({ items: [item('1', { tags: ['Silber', 'Rom'] })], total: 1 }),
  );
});

describe('ItemList narrowed to one tag', () => {
  it('lists every tag until a card’s tag is pressed, saying so in a chip', async () => {
    renderList();
    expect(tagAsked()).toBe('');
    expect(screen.queryByTestId('tag-filter')).toBeNull();

    await pressTag('Silber');

    expect(tagAsked()).toBe('Silber');
    expect(screen.getByRole('group', { name: 'Tag filter' })).toHaveTextContent(
      'Silber',
    );
  });

  it('shows every tag again on ×', async () => {
    renderList();
    await pressTag('Silber');

    await userEvent.click(
      screen.getByRole('button', { name: 'Show every tag' }),
    );

    expect(tagAsked()).toBe('');
    expect(screen.queryByTestId('tag-filter')).toBeNull();
  });

  it('announces how many entries carry the tag', async () => {
    useItemsMock.mockReturnValue(
      itemsState({
        items: [
          item('1', { tags: ['Silber'] }),
          item('2', { tags: ['Silber'] }),
        ],
        total: 2,
      }),
    );
    renderList();

    await pressTag('Silber');

    expect(screen.getByTestId('search-status')).toHaveTextContent('2 results');
  });

  it('says no entry carries the tag, rather than nothing at all, when the list comes back empty', async () => {
    // An entry edited or deleted meanwhile: the tag pressed matches nothing by the time the list reloads.
    useItemsMock.mockImplementation(
      (_category: string, _query: string, _size: number, { tag = '' } = {}) =>
        tag
          ? itemsState({ items: [], total: 0 })
          : itemsState({ items: [item('1', { tags: ['Silber'] })], total: 1 }),
    );
    renderList();

    await pressTag('Silber');

    expect(screen.getByTestId('empty-title')).toHaveTextContent(
      'No entries tagged Silber',
    );
    expect(
      screen.getByText('Show every tag to see all the entries again.'),
    ).toBeVisible();
  });
});
