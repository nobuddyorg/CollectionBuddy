// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearPendingDeletes,
  hideDeleted,
  readHiddenIds,
  showAgain,
  useHiddenIds,
  withoutHidden,
} from './pendingDeletes';

beforeEach(clearPendingDeletes);

describe('the hidden ids', () => {
  it('gathers what is deleted and gives back only what is undone', () => {
    hideDeleted('a');
    hideDeleted('b');
    expect([...readHiddenIds()]).toEqual(['a', 'b']);

    showAgain('a');
    expect([...readHiddenIds()]).toEqual(['b']);
  });

  it('forgets every one when cleared', () => {
    hideDeleted('a');

    clearPendingDeletes();

    expect(readHiddenIds().size).toBe(0);
  });
});

describe('withoutHidden', () => {
  const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];

  it('leaves out the hidden rows, keeping the order of the rest', () => {
    expect(withoutHidden(rows, new Set(['b']))).toEqual([
      { id: 'a' },
      { id: 'c' },
    ]);
  });

  // ItemCard compares the array it is given by reference.
  it('hands back the same array where none of its rows is hidden', () => {
    expect(withoutHidden(rows, new Set(['elsewhere']))).toBe(rows);
  });
});

describe('useHiddenIds', () => {
  it('follows a delete and its Undo', () => {
    const { result } = renderHook(() => useHiddenIds());
    expect(result.current.size).toBe(0);

    act(() => hideDeleted('a'));
    expect(result.current.has('a')).toBe(true);

    act(() => showAgain('a'));
    expect(result.current.has('a')).toBe(false);
  });

  // The list is mounted afresh on every collection switch, and the toast outlives it.
  it('knows of a delete made before it mounted', () => {
    hideDeleted('a');

    const { result } = renderHook(() => useHiddenIds());

    expect(result.current.has('a')).toBe(true);
  });

  it('stops listening once unmounted', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useHiddenIds());

    unmount();

    expect(remove).toHaveBeenCalledWith(
      'collectionbuddy:pending-deletes',
      expect.any(Function),
    );
    remove.mockRestore();
  });

  it('hides nothing on the server', () => {
    function Probe() {
      return <span>{useHiddenIds().size}</span>;
    }
    hideDeleted('a');

    expect(renderToString(<Probe />)).toBe('<span>0</span>');
  });
});
