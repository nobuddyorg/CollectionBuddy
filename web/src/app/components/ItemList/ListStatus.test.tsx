// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { ListStatus } from './ListStatus';

type Props = Parameters<typeof ListStatus>[0];

const ONE_PAGE: Props = {
  settled: true,
  search: 'inactive',
  filtered: false,
  total: 6,
  page: 1,
  totalPages: 1,
};

function announced(props: Partial<Props>) {
  render(
    <I18nProvider>
      <ListStatus {...ONE_PAGE} {...props} />
    </I18nProvider>,
  );
  return screen.getByTestId('search-status').textContent;
}

beforeEach(() => {
  window.localStorage.setItem('lang', 'en');
});

describe('ListStatus', () => {
  it.each<[string, Partial<Props>, string]>([
    ['nothing for a whole collection on its one page', {}, ''],
    [
      'the page of a longer one',
      { total: 20, page: 2, totalPages: 3 },
      'Page 2 of 3',
    ],
    // Choosing a larger page size replaces the grid too.
    [
      'the only page where the page size can be changed',
      { total: 7 },
      'Page 1 of 1',
    ],
    ['the matches of a search', { search: 'active' }, '6 results'],
    ['the matches of a filter', { filtered: true, total: 1 }, '1 result'],
    [
      'matches and page together',
      { search: 'active', total: 12, page: 2, totalPages: 2 },
      '12 results, Page 2 of 2',
    ],
    [
      'a term too short to search by',
      { search: 'tooShort' },
      'Keep typing to search',
    ],
    [
      'the matches of a filter beside a term too short',
      { search: 'tooShort', filtered: true },
      '6 results',
    ],
    [
      'nothing before the entries are in',
      { settled: false, search: 'active', total: 20 },
      '',
    ],
  ])('announces %s', (_what, props, text) => {
    expect(announced(props)).toBe(text);
  });

  it('announces politely', () => {
    announced({});

    expect(screen.getByTestId('search-status')).toHaveAttribute(
      'aria-live',
      'polite',
    );
  });
});
