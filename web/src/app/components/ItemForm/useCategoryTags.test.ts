// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { listCategoryTags } from '../../data/tags';
import { useCategoryTags } from './useCategoryTags';

vi.mock('../../data/tags', () => ({ listCategoryTags: vi.fn() }));

type Answer = Awaited<ReturnType<typeof listCategoryTags>>;

describe('useCategoryTags', () => {
  beforeEach(() => {
    vi.mocked(listCategoryTags).mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('is empty at first, then holds the collection’s tags, read once', async () => {
    vi.mocked(listCategoryTags).mockResolvedValue({
      data: ['silver', 'gold'],
      error: null,
    });
    const { result, rerender } = renderHook(() => useCategoryTags('cat-1'));
    expect(result.current).toEqual([]);

    await waitFor(() => expect(result.current).toEqual(['silver', 'gold']));
    rerender();

    expect(listCategoryTags).toHaveBeenCalledExactlyOnceWith('cat-1');
  });

  it('stays empty when the read fails, and logs why', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('offline');
    vi.mocked(listCategoryTags).mockResolvedValue({ data: null, error });

    const { result } = renderHook(() => useCategoryTags('cat-1'));

    await waitFor(() =>
      expect(log).toHaveBeenCalledWith(
        'reading the collection’s tags failed',
        error,
      ),
    );
    expect(result.current).toEqual([]);
  });

  it('reads another collection’s tags, and drops a late answer for the first', async () => {
    let answerFirst: (answer: Answer) => void = () => {};
    vi.mocked(listCategoryTags)
      .mockReturnValueOnce(
        new Promise((resolve) => {
          answerFirst = resolve;
        }),
      )
      .mockResolvedValueOnce({ data: ['stamp'], error: null });
    const { result, rerender } = renderHook(
      ({ categoryId }) => useCategoryTags(categoryId),
      { initialProps: { categoryId: 'cat-1' } },
    );

    rerender({ categoryId: 'cat-2' });
    await waitFor(() => expect(result.current).toEqual(['stamp']));
    await act(async () => answerFirst({ data: ['silver'], error: null }));

    expect(result.current).toEqual(['stamp']);
  });
});
