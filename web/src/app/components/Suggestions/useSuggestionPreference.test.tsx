// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  optIntoSuggestions,
  readSuggestionOptIn,
} from '../../data/suggestionOptIn';
import { claimUserData } from '../../userData';
import { loadSwitch } from './suggestionSwitch';
import { useSuggestionPreference } from './useSuggestionPreference';

vi.mock('../../data/suggestionOptIn');

const preference = () => renderHook(() => useSuggestionPreference());
const databaseSays = (optedIn: boolean) =>
  vi.mocked(readSuggestionOptIn).mockResolvedValue({
    data: optedIn,
    error: null,
  });

beforeEach(() => {
  localStorage.clear();
  claimUserData('uid-1');
  vi.mocked(optIntoSuggestions).mockReset().mockResolvedValue({ error: null });
  vi.mocked(readSuggestionOptIn).mockReset();
  databaseSays(false);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useSuggestionPreference', () => {
  it('is off until the database says the account opted in', async () => {
    databaseSays(true);
    const { result } = preference();
    expect(result.current).toMatchObject({ state: 'unknown', enabled: false });

    await waitFor(() => expect(result.current.enabled).toBe(true));
    expect(result.current.state).toBe('on');
  });

  it('shows at once what is known, and asks again each time it is first shown', async () => {
    databaseSays(true);
    await loadSwitch();
    databaseSays(false);

    const { result, rerender } = preference();
    expect(result.current.enabled).toBe(true);
    await waitFor(() => expect(result.current.state).toBe('off'));

    rerender();
    expect(readSuggestionOptIn).toHaveBeenCalledTimes(2);
  });

  it('keeps two that show it in step', async () => {
    const first = preference();
    const second = preference();
    await waitFor(() => expect(second.result.current.state).toBe('off'));

    await act(async () => first.result.current.setEnabled(true));

    expect(second.result.current.enabled).toBe(true);
    expect(localStorage).toHaveLength(1);
  });

  it('can be asked for again', async () => {
    const { result } = preference();
    await waitFor(() => expect(result.current.state).toBe('off'));
    databaseSays(true);

    await act(async () => result.current.retry());

    expect(result.current.enabled).toBe(true);
  });

  it('renders off on the server', async () => {
    databaseSays(true);
    await loadSwitch();
    const Probe = () => <span>{useSuggestionPreference().state}</span>;

    expect(renderToString(<Probe />)).toContain('unknown');
  });
});
