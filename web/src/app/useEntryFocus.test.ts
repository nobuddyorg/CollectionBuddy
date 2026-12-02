// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useEntryFocus } from './useEntryFocus';

function setup() {
  const selectCategory = vi.fn<(id: string | null) => void>();
  const hook = renderHook(({ select }) => useEntryFocus(select), {
    initialProps: { select: selectCategory },
  });
  return { selectCategory, ...hook };
}

describe('useEntryFocus', () => {
  it('starts unsearched, on the first visit', () => {
    const { result } = setup();

    expect(result.current.focus).toEqual({ query: '', visit: 0 });
  });

  it("opens a lookup's entry: its collection, searched for its title, mounted afresh", () => {
    const { result, selectCategory } = setup();

    act(() => result.current.openEntry({ categoryId: 'c1', title: 'Penny' }));

    expect(selectCategory).toHaveBeenCalledWith('c1');
    expect(result.current.focus).toEqual({ query: 'Penny', visit: 1 });
  });

  it('mounts the list afresh for each entry opened, even in the open collection', () => {
    const { result } = setup();

    act(() => result.current.openEntry({ categoryId: 'c1', title: 'Penny' }));
    act(() => result.current.openEntry({ categoryId: 'c1', title: 'Penny' }));

    expect(result.current.focus).toEqual({ query: 'Penny', visit: 2 });
  });

  it('starts a collection picked by hand unsearched, without remounting the list', () => {
    const { result, selectCategory } = setup();
    act(() => result.current.openEntry({ categoryId: 'c1', title: 'Penny' }));

    act(() => result.current.selectByHand('c2'));

    expect(selectCategory).toHaveBeenLastCalledWith('c2');
    expect(result.current.focus).toEqual({ query: '', visit: 1 });
  });

  it('passes no collection on when none is picked', () => {
    const { result, selectCategory } = setup();

    act(() => result.current.selectByHand(null));

    expect(selectCategory).toHaveBeenCalledWith(null);
  });

  it('selects through the latest selectCategory it was given', () => {
    const { result, rerender, selectCategory } = setup();
    const latest = vi.fn<(id: string | null) => void>();
    rerender({ select: latest });

    act(() => result.current.openEntry({ categoryId: 'c1', title: 'Penny' }));
    act(() => result.current.selectByHand('c2'));

    expect(latest.mock.calls).toEqual([['c1'], ['c2']]);
    expect(selectCategory).not.toHaveBeenCalled();
  });

  it('keeps both callbacks while selectCategory stays the same', () => {
    const { result, rerender, selectCategory } = setup();
    const { openEntry, selectByHand } = result.current;

    rerender({ select: selectCategory });

    expect(result.current.openEntry).toBe(openEntry);
    expect(result.current.selectByHand).toBe(selectByHand);
  });
});
