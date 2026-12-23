// @vitest-environment jsdom
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { EntriesEmptyState } from './EntriesEmptyState';

function Searched() {
  const [query, setQuery] = useState('coin');
  return (
    <main id="main-content" tabIndex={-1}>
      <EntriesEmptyState
        query={query}
        searchActive={query !== ''}
        place=""
        tag=""
        canEdit
        onClearSearch={() => setQuery('')}
      />
    </main>
  );
}

it('clears the search, focus moving to the main content instead of being lost with the button', async () => {
  window.localStorage.setItem('lang', 'en');
  render(<Searched />, { wrapper: I18nProvider });

  await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));

  expect(screen.queryByTestId('empty-clear-search')).not.toBeInTheDocument();
  expect(screen.getByRole('main')).toHaveFocus();
});
