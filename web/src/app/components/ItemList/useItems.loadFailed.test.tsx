// @vitest-environment jsdom
import { act, renderHook, screen, waitFor } from '@testing-library/react';
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type MockInstance,
} from 'vitest';

import { ToastWrapper as wrapper } from '../providers.test-support';
import { forgetPrefetchedFirstPage } from './firstPagePrefetch';
import { item } from './item.test-support';
import { useItems } from './useItems';
import type { listItems } from '../../data/itemPage';

const { listItemsMock } = vi.hoisted(() => ({ listItemsMock: vi.fn() }));

vi.mock('../../data/itemPage', () => ({
  listItems: (...args: unknown[]) =>
    listItemsMock(...args) as ReturnType<typeof listItems>,
}));

const FAILED = {
  data: null,
  error: new Error('offline'),
  count: null,
  imageRows: null,
};
const ONE_ENTRY = {
  data: [item('coin', { title: 'Denarius' })],
  error: null,
  count: 1,
  imageRows: [],
};

// What postgrest-js does: an aborted fetch resolves with an AbortError `error` instead of rejecting.
function resolvesWithAbortErrorOnAbort({
  signal,
}: Parameters<typeof listItems>[0]) {
  return new Promise((resolve) => {
    signal!.addEventListener('abort', () =>
      resolve({
        data: null,
        error: { message: 'AbortError' },
        count: null,
        imageRows: null,
      }),
    );
  });
}

describe('useItems load failure', () => {
  let consoleError: MockInstance<typeof console.error>;

  beforeEach(() => {
    window.localStorage.setItem('lang', 'en');
    listItemsMock.mockReset();
    forgetPrefetchedFirstPage();
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('has not failed before any answer arrives', () => {
    listItemsMock.mockReturnValue(new Promise(() => {}));

    const { result } = renderHook(() => useItems('cat1', '', 9), { wrapper });

    expect(result.current.loadFailed).toBe(false);
  });

  it('marks a failed load apart from an empty category', async () => {
    listItemsMock.mockResolvedValue(FAILED);

    const { result } = renderHook(() => useItems('cat1', '', 9), { wrapper });

    await waitFor(() => expect(result.current.loadFailed).toBe(true));
    expect(result.current.items).toEqual([]);
    expect(result.current.loading).toBe(false);
  });

  it('keeps the search wording for a failed search', async () => {
    listItemsMock.mockResolvedValue(FAILED);

    renderHook(() => useItems('cat1', 'denar', 9), { wrapper });

    expect(
      await screen.findByText('Search failed. Please try again.'),
    ).toBeInTheDocument();
    // Only spoken: the list's own message stands in the entries' place.
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('clears the failure once a retry answers', async () => {
    listItemsMock.mockResolvedValueOnce(FAILED).mockResolvedValue(ONE_ENTRY);
    const { result } = renderHook(() => useItems('cat1', '', 9), { wrapper });
    await waitFor(() => expect(result.current.loadFailed).toBe(true));

    await act(() => result.current.reload());

    expect(result.current.loadFailed).toBe(false);
    expect(result.current.items.map((entry) => entry.id)).toEqual(['coin']);
  });

  it('keeps the failure while a retry fails again', async () => {
    listItemsMock.mockResolvedValue(FAILED);
    const { result } = renderHook(() => useItems('cat1', '', 9), { wrapper });
    await waitFor(() => expect(result.current.loadFailed).toBe(true));

    await act(() => result.current.reload());

    expect(result.current.loadFailed).toBe(true);
  });

  const PAGE_ONE = { ...ONE_ENTRY, count: 20 };

  // Page 1's entries under a pager on 2 would pass for page 2's.
  it('shows none of the last page when the next one fails, and keeps the pager', async () => {
    listItemsMock.mockResolvedValueOnce(PAGE_ONE).mockResolvedValue(FAILED);
    const { result } = renderHook(() => useItems('cat1', '', 9), { wrapper });
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    act(() => result.current.setPage(2));
    await waitFor(() => expect(result.current.loadFailed).toBe(true));

    expect(result.current.items).toEqual([]);
    expect(result.current).toMatchObject({ total: 20, page: 2, totalPages: 3 });
  });

  it('only speaks of the failure on the way back to a page no longer on screen', async () => {
    listItemsMock.mockResolvedValueOnce(PAGE_ONE).mockResolvedValue(FAILED);
    const { result } = renderHook(() => useItems('cat1', '', 9), { wrapper });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    act(() => result.current.setPage(2));
    await waitFor(() => expect(result.current.loadFailed).toBe(true));

    act(() => result.current.setPage(1));
    await waitFor(() => expect(listItemsMock).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.items).toEqual([]);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows none of the whole collection when a search of it fails', async () => {
    listItemsMock.mockResolvedValueOnce(PAGE_ONE).mockResolvedValue(FAILED);
    const { result, rerender } = renderHook(
      ({ query }: { query: string }) => useItems('cat1', query, 9),
      { wrapper, initialProps: { query: '' } },
    );
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    rerender({ query: 'zinn' });
    await waitFor(() => expect(result.current.loadFailed).toBe(true));

    expect(result.current.items).toEqual([]);
  });

  it('keeps the entries when only a refresh of the same list fails', async () => {
    listItemsMock.mockResolvedValueOnce(PAGE_ONE).mockResolvedValue(FAILED);
    const { result } = renderHook(() => useItems('cat1', '', 9), { wrapper });
    await waitFor(() => expect(result.current.items).toHaveLength(1));

    await act(() => result.current.reload({ silent: true }));

    expect(result.current.loadFailed).toBe(true);
    expect(result.current.items.map((entry) => entry.id)).toEqual(['coin']);
    // The entries on screen say nothing of it.
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Could not load entries. Please try again.',
    );
    expect(consoleError).toHaveBeenCalledWith('load items', FAILED.error);
  });

  it('only speaks of a failed refresh where the list was empty', async () => {
    listItemsMock
      .mockResolvedValueOnce({ data: [], count: 0, error: null })
      .mockResolvedValue(FAILED);
    const { result } = renderHook(() => useItems('cat1', '', 9), { wrapper });
    await waitFor(() => expect(result.current.loading).toBe(false));

    await act(() => result.current.reload({ silent: true }));

    expect(result.current.loadFailed).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  // A superseded load answers with an AbortError, which is not a failure the collector should see.
  it('stays silent about a load a newer one aborted', async () => {
    listItemsMock
      .mockImplementationOnce(resolvesWithAbortErrorOnAbort)
      .mockResolvedValue(ONE_ENTRY);
    const { result } = renderHook(() => useItems('cat1', '', 9), { wrapper });

    await act(() => result.current.reload());

    expect(result.current.loadFailed).toBe(false);
    expect(consoleError).not.toHaveBeenCalled();
  });
});
