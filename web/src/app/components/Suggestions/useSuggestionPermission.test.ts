// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  readSuggestionPermission,
  type SuggestionPermission,
} from '../../data/suggestionOptIn';
import type { ReadResult } from '../../lib/pages';
import {
  isBlocked,
  useSuggestionPermission,
  type PermissionState,
} from './useSuggestionPermission';

vi.mock('../../data/suggestionOptIn');

const says = (permission: SuggestionPermission) =>
  vi
    .mocked(readSuggestionPermission)
    .mockResolvedValue({ data: permission, error: null });
const pending = () => {
  const answer = Promise.withResolvers<ReadResult<SuggestionPermission>>();
  vi.mocked(readSuggestionPermission).mockReturnValueOnce(answer.promise);
  return answer;
};
const render = (initialProps = { categoryId: 'coins', enabled: true }) =>
  renderHook(
    ({ categoryId, enabled }) => useSuggestionPermission(categoryId, enabled),
    { initialProps },
  );

beforeEach(() => {
  vi.mocked(readSuggestionPermission).mockReset();
  says('allowed');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useSuggestionPermission', () => {
  it('asks once suggestions are on, and is unknown until answered', async () => {
    says('owner_off');
    const { result, rerender } = render({
      categoryId: 'coins',
      enabled: false,
    });
    expect(readSuggestionPermission).not.toHaveBeenCalled();

    rerender({ categoryId: 'coins', enabled: true });
    expect(result.current.permission).toBe('unknown');

    await waitFor(() => expect(result.current.permission).toBe('owner_off'));
    expect(readSuggestionPermission).toHaveBeenCalledExactlyOnceWith('coins');
  });

  it('answers a check with what holds now, and shows it', async () => {
    const { result } = render();
    await waitFor(() => expect(result.current.permission).toBe('allowed'));
    says('owner_off');

    await act(async () =>
      expect(await result.current.check()).toBe('owner_off'),
    );

    expect(result.current.permission).toBe('owner_off');
  });

  it('never reads a failure as allowed, and keeps showing what was known', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    says('owner_off');
    const { result } = render();
    await waitFor(() => expect(result.current.permission).toBe('owner_off'));
    const error = new Error('offline');
    vi.mocked(readSuggestionPermission).mockResolvedValue({
      data: null,
      error,
    });

    await act(async () => expect(await result.current.check()).toBe('unknown'));

    expect(result.current.permission).toBe('owner_off');
    expect(log).toHaveBeenCalledExactlyOnceWith(
      'reading whether a photo may be sent failed',
      error,
    );
  });

  it('takes the function’s refusal over an answer still on its way', async () => {
    const late = pending();
    const { result } = render();

    act(() => result.current.markRefused('no_access'));
    await act(async () => late.resolve({ data: 'allowed', error: null }));

    expect(result.current.permission).toBe('no_access');
  });

  it('asks about the collection it is shown for', async () => {
    const { rerender } = render();

    rerender({ categoryId: 'stamps', enabled: true });

    expect(readSuggestionPermission).toHaveBeenLastCalledWith('stamps');
    await act(async () => {});
  });
});

describe('isBlocked', () => {
  it.each<[PermissionState, boolean]>([
    ['allowed', false],
    ['unknown', false],
    ['off', true],
    ['owner_off', true],
    ['no_access', true],
  ])('%s: %s', (permission, blocked) => {
    expect(isBlocked(permission)).toBe(blocked);
  });
});
