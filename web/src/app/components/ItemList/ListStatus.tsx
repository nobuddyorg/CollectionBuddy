'use client';

import { useI18n } from '../../i18n/useI18n';
import { PAGE_SIZES } from './paging';
import type { SearchStatus } from './searchStatus';

/** Tells a screen reader, which cannot see the grid change, what a search, a filter or a new page left on it. */
export function ListStatus({
  settled,
  search,
  filtered,
  total,
  page,
  totalPages,
}: {
  /** False while loading and after a failed load, when no entries answer the question asked. */
  settled: boolean;
  search: SearchStatus['kind'];
  /** Narrowed to one place or tag. */
  filtered: boolean;
  total: number;
  page: number;
  totalPages: number;
}) {
  const { t, tCount } = useI18n();
  const messages: string[] = [];
  if (search === 'active' || filtered) {
    messages.push(tCount('item_list.results_count', { count: total }));
  } else if (search === 'tooShort') {
    // Too short to filter by, so a count would pass off the whole category as results.
    messages.push(t('item_list.search_too_short'));
  }
  // Wherever the page or the page size can be changed.
  if (total > PAGE_SIZES[0]) {
    messages.push(t('item_list.page_status', { page, total: totalPages }));
  }

  return (
    <span data-testid="search-status" className="sr-only" aria-live="polite">
      {settled ? messages.join(', ') : ''}
    </span>
  );
}
