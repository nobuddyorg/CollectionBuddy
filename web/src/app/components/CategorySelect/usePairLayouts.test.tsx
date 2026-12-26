// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  PAIR_LAYOUTS_STORAGE_KEY,
  parsePairLayouts,
  usePairLayouts,
} from './usePairLayouts';

const COINS = { id: 'coins', pair_layout: 'square' as const };
const POSTCARDS = { id: 'postcards', pair_layout: 'portrait' as const };

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('parsePairLayouts', () => {
  it('reads the layout of each category', () => {
    expect([
      ...parsePairLayouts('{"a":"square","b":"portrait","c":"whole"}'),
    ]).toEqual([
      ['a', 'square'],
      ['b', 'portrait'],
      ['c', 'whole'],
    ]);
  });

  it('leaves out what is no layout, and keeps the rest', () => {
    expect([...parsePairLayouts('{"a":"round","b":1,"c":"whole"}')]).toEqual([
      ['c', 'whole'],
    ]);
  });

  it.each([null, '', 'whole', '{"a":', 'null', '3', '"whole"', '["whole2"]'])(
    'finds nothing in %s',
    (stored) => {
      expect([...parsePairLayouts(stored)]).toEqual([]);
    },
  );
});

describe('usePairLayouts', () => {
  it('starts from the layout the category came with', () => {
    const { result } = renderHook(() => usePairLayouts());

    expect(result.current.pairLayoutOf(COINS)).toBe('square');
    expect(result.current.pairLayoutOf(POSTCARDS)).toBe('portrait');
  });

  it('shows a choice at once, for that category alone, and stores it on this device', () => {
    const { result } = renderHook(() => usePairLayouts());

    act(() => result.current.choosePairLayout('coins', 'whole'));

    expect(result.current.pairLayoutOf(COINS)).toBe('whole');
    expect(result.current.pairLayoutOf(POSTCARDS)).toBe('portrait');
    expect(localStorage.getItem('pairLayouts')).toBe('{"coins":"whole"}');
  });

  it('keeps the other categories’ choices, and lets one go back to where it started', () => {
    const { result } = renderHook(() => usePairLayouts());

    act(() => result.current.choosePairLayout('coins', 'whole'));
    act(() => result.current.choosePairLayout('postcards', 'square'));
    act(() => result.current.choosePairLayout('coins', 'square'));

    expect(result.current.pairLayoutOf(COINS)).toBe('square');
    expect(result.current.pairLayoutOf(POSTCARDS)).toBe('square');
  });

  it('keeps the cards in step with the panel within one tab', () => {
    const panel = renderHook(() => usePairLayouts());
    const cards = renderHook(() => usePairLayouts());

    act(() => panel.result.current.choosePairLayout('coins', 'portrait'));

    expect(cards.result.current.pairLayoutOf(COINS)).toBe('portrait');
  });

  it('follows a choice made in another tab', () => {
    const { result } = renderHook(() => usePairLayouts());

    act(() => {
      localStorage.setItem(PAIR_LAYOUTS_STORAGE_KEY, '{"coins":"whole"}');
      window.dispatchEvent(new Event('storage'));
    });

    expect(result.current.pairLayoutOf(COINS)).toBe('whole');
  });

  it('stops listening once unmounted', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => usePairLayouts());

    unmount();

    expect(remove).toHaveBeenCalledWith('storage', expect.any(Function));
    expect(remove).toHaveBeenCalledWith(
      'collectionbuddy:pair-layouts',
      expect.any(Function),
    );
  });

  it('renders the category’s own on the server', () => {
    function Probe() {
      return <span>{usePairLayouts().pairLayoutOf(POSTCARDS)}</span>;
    }
    localStorage.setItem(PAIR_LAYOUTS_STORAGE_KEY, '{"postcards":"whole"}');

    expect(renderToString(<Probe />)).toContain('portrait');
  });

  it('shows the category’s own when storage refuses access', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });

    const { result } = renderHook(() => usePairLayouts());

    expect(result.current.pairLayoutOf(POSTCARDS)).toBe('portrait');
  });
});
