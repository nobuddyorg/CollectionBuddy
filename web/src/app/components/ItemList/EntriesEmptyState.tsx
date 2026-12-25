'use client';

import { useI18n } from '../../i18n/useI18n';
import { focusMainContent } from '../../lib/focusMainContent';
import EmptyState from '../EmptyState';
import { buttonClasses } from '../ui/buttonClasses';

/** "No entries", "No results", "No entries at" a place or "No entries tagged" a tag, each with the way back that fits it. */
export function EntriesEmptyState({
  query,
  searchActive,
  place,
  tag,
  canEdit,
  onClearSearch,
}: {
  /** The debounced search, '' for none. */
  query: string;
  /** Whether the search was long enough to filter at all. */
  searchActive: boolean;
  /** The place the list is narrowed to, '' for every place. */
  place: string;
  /** The tag the list is narrowed to, '' for every tag. */
  tag: string;
  canEdit: boolean;
  onClearSearch: () => void;
}) {
  const { t } = useI18n();
  let title = t('item_list.no_items_title');
  // A viewer's New entry button is disabled, so their hint must not point at it.
  let hint = canEdit
    ? t('item_list.no_items_hint')
    : t('item_list.no_items_hint_read_only');
  if (searchActive) {
    title = t('item_list.no_results_title', { query });
    hint = t('item_list.no_results_hint');
  } else if (place) {
    title = t('item_list.place_empty_title', { place });
    hint = t('item_list.place_empty_hint');
  } else if (tag) {
    title = t('item_list.tag_empty_title', { tag });
    hint = t('item_list.tag_empty_hint');
  }
  return (
    <EmptyState
      symbol={query ? '🔍' : '🧺'}
      title={title}
      hint={hint}
      titleTestId="empty-title"
    >
      {query && (
        <button
          type="button"
          data-testid="empty-clear-search"
          onClick={() => {
            onClearSearch();
            focusMainContent();
          }}
          className={buttonClasses('text-foreground')}
        >
          {t('item_list.search_clear')}
        </button>
      )}
    </EmptyState>
  );
}
