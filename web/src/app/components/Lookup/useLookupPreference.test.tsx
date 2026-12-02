// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  LOOKUP_STORAGE_KEY,
  readLookupEnabled,
  useLookupPreference,
} from './useLookupPreference';

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useLookupPreference', () => {
  it('is off until this browser opts in', () => {
    const { result } = renderHook(() => useLookupPreference());

    expect(result.current.enabled).toBe(false);
  });

  it('turns on and off, remembering the choice in local storage', () => {
    const { result } = renderHook(() => useLookupPreference());

    act(() => result.current.setEnabled(true));
    expect(result.current.enabled).toBe(true);
    expect(localStorage.getItem(LOOKUP_STORAGE_KEY)).toBe('on');

    act(() => result.current.setEnabled(false));
    expect(result.current.enabled).toBe(false);
    expect(localStorage.getItem(LOOKUP_STORAGE_KEY)).toBeNull();
  });

  it('keeps the choice under its own key, apart from background removal', () => {
    expect(LOOKUP_STORAGE_KEY).toBe('photoLookup');
  });

  it('follows a change made in another tab', () => {
    const { result } = renderHook(() => useLookupPreference());

    act(() => {
      localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');
      window.dispatchEvent(new Event('storage'));
    });

    expect(result.current.enabled).toBe(true);
  });

  it('keeps two mounted controls in step within one tab', () => {
    const first = renderHook(() => useLookupPreference());
    const second = renderHook(() => useLookupPreference());

    act(() => first.result.current.setEnabled(true));

    expect(second.result.current.enabled).toBe(true);
  });

  it('stops listening once unmounted', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = renderHook(() => useLookupPreference());

    unmount();

    expect(remove).toHaveBeenCalledWith('storage', expect.any(Function));
    expect(remove).toHaveBeenCalledWith(
      'collectionbuddy:photo-lookup',
      expect.any(Function),
    );
  });

  it('renders off on the server', () => {
    function Probe() {
      return <span>{String(useLookupPreference().enabled)}</span>;
    }
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'on');

    expect(renderToString(<Probe />)).toContain('false');
  });
});

describe('readLookupEnabled', () => {
  it('reads only the exact opt-in value as on', () => {
    localStorage.setItem(LOOKUP_STORAGE_KEY, 'yes');

    expect(readLookupEnabled()).toBe(false);
  });

  it('stays off when storage refuses access', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });

    expect(readLookupEnabled()).toBe(false);
  });
});
