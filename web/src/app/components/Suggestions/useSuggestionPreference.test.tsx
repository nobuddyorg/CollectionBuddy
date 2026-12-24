// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { claimUserData, forgetUserData } from '../../userData';
import {
  forgetSuggestionPreference,
  suggestionStorageKey,
  useSuggestionPreference,
} from './useSuggestionPreference';

const preference = () => renderHook(() => useSuggestionPreference());

beforeEach(() => {
  localStorage.clear();
  claimUserData('uid-1');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useSuggestionPreference', () => {
  it('is off until the account opts in on this browser', () => {
    expect(preference().result.current.enabled).toBe(false);
  });

  it('turns on and off, remembering the choice under a key that names the account', () => {
    const { result } = preference();

    act(() => result.current.setEnabled(true));
    expect(result.current.enabled).toBe(true);
    expect(localStorage.getItem('photoSuggestions.uid-1')).toBe('on');

    act(() => result.current.setEnabled(false));
    expect(result.current.enabled).toBe(false);
    expect(localStorage.getItem('photoSuggestions.uid-1')).toBeNull();
  });

  it('stays off for another account on the same device, and on for the first when it returns', () => {
    const { result } = preference();
    act(() => result.current.setEnabled(true));

    forgetUserData();
    claimUserData('uid-2');
    expect(preference().result.current.enabled).toBe(false);

    claimUserData('uid-1');
    expect(preference().result.current.enabled).toBe(true);
  });

  it('is off, and cannot be turned on, while nobody is signed in', () => {
    forgetUserData();
    const { result } = preference();

    act(() => result.current.setEnabled(true));

    expect(result.current.enabled).toBe(false);
    expect(localStorage).toHaveLength(0);
  });

  it('is off for nobody, even where a key happens to say so', () => {
    forgetUserData();
    localStorage.setItem('photoSuggestions.null', 'on');

    expect(preference().result.current.enabled).toBe(false);
  });

  it('reads only the exact opt-in value as on', () => {
    localStorage.setItem(suggestionStorageKey('uid-1'), 'yes');

    expect(preference().result.current.enabled).toBe(false);
  });

  it('follows a change made in another tab', () => {
    const { result } = preference();

    act(() => {
      localStorage.setItem(suggestionStorageKey('uid-1'), 'on');
      window.dispatchEvent(new Event('storage'));
    });

    expect(result.current.enabled).toBe(true);
  });

  it('keeps two mounted controls in step within one tab', () => {
    const first = preference();
    const second = preference();

    act(() => first.result.current.setEnabled(true));

    expect(second.result.current.enabled).toBe(true);
  });

  it('stops listening once unmounted', () => {
    const remove = vi.spyOn(window, 'removeEventListener');

    preference().unmount();

    expect(remove).toHaveBeenCalledWith('storage', expect.any(Function));
    expect(remove).toHaveBeenCalledWith(
      'collectionbuddy:photo-suggestions',
      expect.any(Function),
    );
  });

  it('renders off on the server', () => {
    function Probe() {
      return <span>{String(useSuggestionPreference().enabled)}</span>;
    }
    localStorage.setItem(suggestionStorageKey('uid-1'), 'on');

    expect(renderToString(<Probe />)).toContain('false');
  });
});

describe('forgetSuggestionPreference', () => {
  it('removes that account’s choice only, telling whoever shows it', () => {
    localStorage.setItem(suggestionStorageKey('uid-1'), 'on');
    localStorage.setItem(suggestionStorageKey('uid-2'), 'on');
    const { result } = preference();

    act(() => forgetSuggestionPreference('uid-1'));

    expect(result.current.enabled).toBe(false);
    expect(localStorage.getItem(suggestionStorageKey('uid-1'))).toBeNull();
    expect(localStorage.getItem(suggestionStorageKey('uid-2'))).toBe('on');
  });
});
