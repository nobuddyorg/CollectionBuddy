'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { useToast } from '../Toast/ToastProvider';
import { listItems } from '../../data/itemPage';
import {
  clampPage,
  pageCount,
  pageHolding,
  pageRange,
  type PageSize,
} from './paging';
import { takePrefetchedFirstPage } from './firstPagePrefetch';
import { useSyncedRef } from '../../lib/useSyncedRef';
import type { PageImages } from './imageEntries';
import { useHiddenIds, withoutHidden } from './pendingDeletes';
import type { ItemLite } from './types';

export function useItems(
  categoryId: string,
  query: string,
  pageSize: PageSize,
  {
    place = '',
    tag = '',
  }: {
    /** One map pin's exact place text, or '' for every place. */
    place?: string;
    /** One card's tag, matched exactly, or '' for every tag. */
    tag?: string;
  } = {},
) {
  const { t } = useI18n();
  const toast = useToast();
  const [items, setItems] = useState<ItemLite[]>([]);
  const [pageImages, setPageImages] = useState<PageImages | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  // Starts true: starting false gave one render that looked exactly like "No entries yet".
  const [loading, setLoading] = useState(true);
  // Kept apart from an empty list: a failed load must not read as a category with no entries.
  const [loadFailed, setLoadFailed] = useState(false);
  // What the entries on screen answer, `null` without any, so a failed load can tell its own list from another one's.
  const shownKey = useRef<string | null>(null);
  // Aborted when superseded or unmounted, so the response stops downloading and its answer is dropped.
  const abortRef = useRef<AbortController | null>(null);
  // Counts non-silent loads in flight, so a superseding silent load cannot leave `loading` stuck true.
  const pendingNonSilent = useRef(0);

  const totalPages = useMemo(
    () => pageCount(total, pageSize),
    [total, pageSize],
  );

  // Clamped in render, not an effect, so `.range()` never asks for an out-of-bounds slice.
  const currentPage = clampPage(page, totalPages);

  // At render time, not in an effect, so the page resets the same render the filters change.
  const filterKey = `${categoryId} ${query} ${place} ${tag}`;
  const [previousFilterKey, setPreviousFilterKey] = useState(filterKey);
  // A new size moves to the page holding the entry that was first on screen, the same render.
  const [previousPageSize, setPreviousPageSize] = useState(pageSize);
  if (filterKey !== previousFilterKey) {
    setPreviousFilterKey(filterKey);
    setPage(1);
  } else if (pageSize !== previousPageSize) {
    setPage(pageHolding(page, { from: previousPageSize, to: pageSize }));
  } else if (page !== currentPage) {
    // Written back, or a later rise in the total lifts the clamp and jumps to the stale page.
    setPage(currentPage);
  }
  if (pageSize !== previousPageSize) setPreviousPageSize(pageSize);

  // Raised as the render that changes what to load, so no frame shows the old list as settled.
  const loadKey = `${filterKey} ${currentPage} ${pageSize}`;
  const [previousLoadKey, setPreviousLoadKey] = useState(loadKey);
  if (loadKey !== previousLoadKey) {
    setPreviousLoadKey(loadKey);
    setLoading(true);
  }

  // `silent` refetches without raising `loading`: a delete already hid its card up front.
  const load = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      if (!silent) pendingNonSilent.current += 1;

      try {
        const { from, to } = pageRange(currentPage, pageSize);
        const search = query.trim();
        // The prefetch is of the unfiltered first page only.
        const prefetched =
          !silent && currentPage === 1 && !search && !place && !tag
            ? takePrefetchedFirstPage(categoryId, pageSize)
            : null;

        const { data, error, count, imageRows } = await (prefetched ??
          listItems({
            categoryId,
            search,
            place,
            tag,
            from,
            to,
            signal: controller.signal,
          }));

        // postgrest-js resolves an aborted fetch with an AbortError `error`: not a failure worth a toast.
        if (controller.signal.aborted) return;
        if (error !== null) {
          setLoadFailed(true);
          const message = search
            ? t('item_list.search_error')
            : t('item_list.load_error');
          if (shownKey.current === loadKey) {
            toast.reportError('load items', error, message);
            return;
          }
          // Another page's or search's entries must not pass for this one's; `total` stays, for the pager.
          shownKey.current = null;
          setItems([]);
          // Only spoken: the list's place says so itself, and stays.
          console.error('load items', error);
          toast.announce(message);
          return;
        }

        shownKey.current = data.length > 0 ? loadKey : null;
        setItems(data);
        setPageImages({
          itemIdsKey: data.map((item) => item.id).join(','),
          rows: imageRows,
        });
        setTotal(count);
        setLoadFailed(false);
      } finally {
        // Runs for a discarded request too, so `loading` ends false whichever request resolves last.
        if (!silent) {
          pendingNonSilent.current -= 1;
          if (pendingNonSilent.current === 0) setLoading(false);
        }
      }
    },
    [categoryId, currentPage, loadKey, pageSize, place, query, tag, t, toast],
  );

  // A filter change aborts the previous load itself; unmount never gets that chance otherwise.
  useEffect(() => {
    void load();
    return () => abortRef.current!.abort();
  }, [load]);

  // One stable identity dispatching through a ref, so a late `reload` resyncs against what is current then.
  const loadRef = useSyncedRef(load);

  const reload = useCallback(
    (options?: { silent?: boolean }) => {
      if (!options?.silent) setLoading(true);
      return loadRef.current(options);
    },
    [loadRef],
  );

  const hiddenIds = useHiddenIds();
  const shownItems = useMemo(
    () => withoutHidden(items, hiddenIds),
    [items, hiddenIds],
  );

  return {
    items: shownItems,
    pageImages,
    // Counted without this page's hidden entries: deleting the only one shows an empty collection, not a skeleton.
    total: total - (items.length - shownItems.length),
    loading,
    loadFailed,
    page: currentPage,
    setPage,
    totalPages,
    reload,
    setItems,
  };
}
