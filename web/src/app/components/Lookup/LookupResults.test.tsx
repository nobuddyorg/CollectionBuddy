// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { SimilarEntry } from '../../data/fingerprints';
import { I18nProvider } from '../../i18n/I18nProvider';
import { LookupResults } from './LookupResults';

const entry = (overrides: Partial<SimilarEntry> = {}): SimilarEntry => ({
  item_id: 'item-1',
  title: 'Sixpence 1937',
  place: 'Trier',
  category_id: 'coins',
  category_name: 'Münzen',
  image_id: 'image-1',
  path_full: 'u/item-1/a.webp',
  path_thumb: 'u/item-1/a_thumb.webp',
  distance: 0.1,
  ...overrides,
});

function renderResults(
  matches: SimilarEntry[],
  photoUrls: Record<string, string> = {},
) {
  const onOpen = vi.fn();
  render(
    <I18nProvider>
      <LookupResults matches={matches} photoUrls={photoUrls} onOpen={onOpen} />
    </I18nProvider>,
  );
  return { onOpen };
}

beforeEach(() => localStorage.setItem('lang', 'en'));

describe('LookupResults', () => {
  it('shows each match with its thumbnail, title, collection and place, nearest first', () => {
    renderResults([entry(), entry({ item_id: 'item-2', title: 'Florin' })], {
      'u/item-1/a_thumb.webp': 'https://signed/thumb',
    });

    const [first, second] = screen.getAllByTestId('lookup-match');
    expect(within(first).getByTestId('lookup-match-title')).toHaveTextContent(
      'Sixpence 1937',
    );
    expect(first).toHaveTextContent('Münzen');
    expect(first).toHaveTextContent('Trier');
    expect(first.querySelector('img')).toHaveAttribute(
      'src',
      'https://signed/thumb',
    );
    expect(within(second).getByTestId('lookup-match-title')).toHaveTextContent(
      'Florin',
    );
  });

  it('shows the full-size photo where there is no thumbnail, and an empty frame where nothing signed', () => {
    renderResults(
      [
        entry({ path_thumb: null }),
        entry({ item_id: 'item-2', path_full: 'u/item-2/b.webp' }),
      ],
      { 'u/item-1/a.webp': 'https://signed/full' },
    );

    const [first, second] = screen.getAllByTestId('lookup-match');
    expect(first.querySelector('img')).toHaveAttribute(
      'src',
      'https://signed/full',
    );
    expect(second.querySelector('img')).toBeNull();
  });

  it('leaves out a place or a collection the entry does not have', () => {
    renderResults([entry({ place: null, category_name: null })]);

    const card = screen.getByTestId('lookup-match');
    expect(card).not.toHaveTextContent('Trier');
    expect(card).not.toHaveTextContent('Münzen');
  });

  it('opens an entry in its collection, by its title', async () => {
    const { onOpen } = renderResults([entry()]);

    await userEvent.click(
      screen.getByRole('button', { name: 'Open Sixpence 1937' }),
    );

    expect(onOpen).toHaveBeenCalledExactlyOnceWith({
      categoryId: 'coins',
      title: 'Sixpence 1937',
    });
  });

  it('offers no Open for an entry in no collection', () => {
    renderResults([entry({ category_id: null })]);

    expect(screen.queryByTestId('lookup-open')).toBeNull();
  });
});
