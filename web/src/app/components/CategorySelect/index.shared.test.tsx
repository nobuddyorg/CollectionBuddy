// @vitest-environment jsdom
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { UseCategories } from './useCategories';
import { useShares } from './useShares';
import type { UseShares } from './useShares';
import {
  categories,
  installHookStates,
  openPanel,
  renderSelect,
} from './index.test-support';
import { sharesState } from './shares.test-support';

vi.mock('../../data/categories', () => ({
  countItemsForCategory: vi.fn(),
}));

// The real hook drives an actual exportCategory() call; only its state matters here.
vi.mock('./useExportCategory', () => ({
  useExportCategory: vi.fn(),
}));

// The real hook reads a ZIP and drives an actual importCategory() call.
vi.mock('./useImportCategory', () => ({
  useImportCategory: vi.fn(),
}));

// The real hook round-trips through Supabase; useShares.test.tsx covers its CRUD.
vi.mock('./useShares', () => ({
  useShares: vi.fn(),
}));

describe('CategorySelect with a shared category', () => {
  beforeEach(installHookStates);

  // user_id is what makes "a" someone else's category here, shared with the default viewer.
  const sharedCategories = [
    {
      id: 'a',
      name: 'Coins',
      user_id: 'other-owner',
      pair_layout: 'square' as const,
    },
    {
      id: 'b',
      name: 'Stamps',
      user_id: 'owner-1',
      pair_layout: 'square' as const,
    },
  ];

  it('marks the shared tab, but not one the viewer owns', async () => {
    renderSelect({ categories: categories({ categories: sharedCategories }) });
    await openPanel();

    const sharedTab = screen.getByRole('tab', { name: /Coins/ });
    expect(
      within(sharedTab).getByRole('img', { name: 'Shared with you' }),
    ).toBeInTheDocument();

    const ownedTab = screen.getByRole('tab', { name: 'Stamps' });
    expect(
      within(ownedTab).queryByRole('img', { name: 'Shared with you' }),
    ).not.toBeInTheDocument();
  });

  it('offers the layout of a pair, as it is this device’s and not the owner’s', async () => {
    renderSelect({ categories: categories({ categories: sharedCategories }) });
    await openPanel();

    await userEvent.click(screen.getByRole('button', { name: 'Portrait' }));

    expect(screen.getByRole('button', { name: 'Portrait' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows the name disabled rather than offering to rename it', async () => {
    renderSelect({ categories: categories({ categories: sharedCategories }) });
    await openPanel();

    const rename = screen.getByLabelText('Rename');
    expect(rename).toHaveValue('Coins');
    expect(rename).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save name' })).toBeDisabled();
  });

  it('does not offer sharing controls for a category the viewer does not own', async () => {
    renderSelect({ categories: categories({ categories: sharedCategories }) });
    await openPanel();
    expect(
      screen.queryByLabelText('Share with (email)'),
    ).not.toBeInTheDocument();
  });

  // A full copy of a collection is the owner's to hand out.
  it('keeps export to the owner', async () => {
    renderSelect({ categories: categories({ categories: sharedCategories }) });
    await openPanel();
    expect(screen.getByRole('button', { name: 'Export' })).toBeDisabled();
  });

  // Delete stays in the same slot but ends only the viewer's own access, via leaveShare.
  it('leaves instead of deleting, with different confirm copy, and falls through to what is left', async () => {
    const leaveShare = vi.fn<UseShares['leaveShare']>().mockResolvedValue(true);
    const deleteCategory = vi.fn<UseCategories['deleteCategory']>();
    vi.mocked(useShares).mockReturnValue(
      sharesState({
        shares: [
          {
            id: 'share-1',
            invited_email: 'me@example.com',
            expires_at: null,
            owner_user_id: 'other-owner',
            role: 'viewer',
          },
        ],
        leaveShare,
      }),
    );
    const { onSelect } = renderSelect({
      categories: categories({ categories: sharedCategories, deleteCategory }),
    });
    await openPanel();
    await userEvent.click(
      screen.getByRole('button', { name: 'Leave collection' }),
    );

    expect(
      await screen.findByText(
        'Leave "Coins"? You\'ll stop seeing it. The owner\'s copy is unaffected.',
      ),
    ).toBeVisible();

    await userEvent.click(screen.getByTestId('confirm-accept'));

    expect(leaveShare).toHaveBeenCalledWith('share-1');
    expect(deleteCategory).not.toHaveBeenCalled();
    expect(onSelect).toHaveBeenCalledWith('b');
  });
});
