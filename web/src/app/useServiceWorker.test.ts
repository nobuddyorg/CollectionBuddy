// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useServiceWorker } from './useServiceWorker';

const CHUNK = 'http://localhost:3000/_next/static/chunks/1.js';

function stubRegistration(
  register = vi.fn<() => Promise<unknown>>().mockResolvedValue(undefined),
) {
  vi.stubGlobal('navigator', { serviceWorker: { register } });
  return register;
}

/** Cache Storage holding `cached` or nothing, beside a page that loaded one chunk. */
function stubCaches(cached?: Response) {
  const cache = {
    match: vi.fn().mockResolvedValue(cached),
    addAll: vi.fn().mockResolvedValue(undefined),
  };
  const open = vi.fn().mockResolvedValue(cache);
  vi.stubGlobal('caches', { open });
  vi.stubGlobal('performance', {
    getEntriesByType: (type: string) =>
      type === 'resource' ? [{ name: CHUNK }] : [],
  });
  return { cache, open };
}

describe('useServiceWorker', () => {
  beforeEach(() => {
    stubCaches();
  });

  afterEach(() => {
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('registers under the base path, with a matching scope', () => {
    const register = stubRegistration();
    renderHook(() => useServiceWorker());
    // NEXT_PUBLIC_BASE_PATH and NEXT_PUBLIC_BUILD_ID are unset outside a build; a build inlines literals.
    expect(register).toHaveBeenCalledWith('/sw.js?build=', { scope: '/' });
  });

  // A new script URL per build is what installs a new worker, and with it a new cache.
  it('names the build in the script URL', () => {
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/CollectionBuddy');
    vi.stubEnv('NEXT_PUBLIC_BUILD_ID', 'build-42');
    const register = stubRegistration();
    renderHook(() => useServiceWorker());
    expect(register).toHaveBeenCalledWith(
      '/CollectionBuddy/sw.js?build=build-42',
      { scope: '/CollectionBuddy/' },
    );
  });

  it('registers once, however often the page re-renders', () => {
    const register = stubRegistration();
    const { rerender } = renderHook(() => useServiceWorker());

    rerender();
    rerender();

    expect(register).toHaveBeenCalledOnce();
  });

  it('does nothing when the browser has no serviceWorker support', () => {
    vi.stubGlobal('navigator', {});
    expect(() => renderHook(() => useServiceWorker())).not.toThrow();
  });

  it('reports a failed registration rather than swallowing it, and caches nothing', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const { open } = stubCaches();
    const failure = new Error('registration failed');
    stubRegistration(vi.fn().mockRejectedValue(failure));
    renderHook(() => useServiceWorker());
    await vi.waitFor(() => expect(consoleError).toHaveBeenCalled());
    expect(consoleError).toHaveBeenCalledExactlyOnceWith(
      'Service worker registration failed:',
      failure,
    );
    expect(open).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  // The first load of a build predates its worker, so nothing it fetched would open offline.
  it("puts the page and the files it loaded in this build's cache", async () => {
    vi.stubEnv('NEXT_PUBLIC_BUILD_ID', 'build-42');
    window.history.replaceState(null, '', '/privacy/?code=secret');
    const { cache, open } = stubCaches();
    stubRegistration();

    renderHook(() => useServiceWorker());

    await vi.waitFor(() => expect(cache.addAll).toHaveBeenCalled());
    expect(open).toHaveBeenCalledWith('collectionbuddy-build-42');
    expect(cache.addAll).toHaveBeenCalledExactlyOnceWith([
      'http://localhost:3000/privacy/',
      CHUNK,
    ]);
  });

  // A signed-out visitor is sent on to the sign-in page while the worker still registers.
  it('keeps the page that was opened, not the one it redirected to meanwhile', async () => {
    const { cache } = stubCaches();
    let registered: (value?: unknown) => void = () => {};
    stubRegistration(
      vi.fn(() => new Promise((resolve) => (registered = resolve))),
    );

    renderHook(() => useServiceWorker());
    window.history.replaceState(null, '', '/login/');
    registered();

    await vi.waitFor(() => expect(cache.addAll).toHaveBeenCalled());
    expect(cache.addAll).toHaveBeenCalledWith([
      'http://localhost:3000/',
      CHUNK,
    ]);
  });

  it('fetches nothing again when the page is cached already', async () => {
    const { cache } = stubCaches(new Response('the page'));
    stubRegistration();

    renderHook(() => useServiceWorker());

    await vi.waitFor(() =>
      expect(cache.match).toHaveBeenCalledWith('http://localhost:3000/'),
    );
    await new Promise((resolve) => setTimeout(resolve));
    expect(cache.addAll).not.toHaveBeenCalled();
  });

  it('reports a page it could not keep, as the failure it is', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const { cache } = stubCaches();
    const failure = new TypeError('Failed to fetch');
    cache.addAll.mockRejectedValue(failure);
    stubRegistration();

    renderHook(() => useServiceWorker());

    await vi.waitFor(() =>
      expect(consoleError).toHaveBeenCalledExactlyOnceWith(
        'Keeping the page for offline use failed:',
        failure,
      ),
    );
    consoleError.mockRestore();
  });
});
