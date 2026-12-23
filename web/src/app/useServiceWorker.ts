'use client';

import { useEffect } from 'react';

import { withBasePath } from './lib/env';
import { BUILD_CACHE_PREFIX, shellUrls } from './lib/shellCache';

/** A build's first page load predates its worker, so the page itself puts what it loaded in that worker's cache. */
async function keepPageForOffline(
  build: string,
  page: Pick<Location, 'origin' | 'pathname'>,
): Promise<void> {
  const loadedUrls = performance
    .getEntriesByType('resource')
    .map((entry) => entry.name);
  const { shellUrl, assetUrls } = shellUrls(page, loadedUrls);
  const cache = await caches.open(`${BUILD_CACHE_PREFIX}${build}`);
  if (await cache.match(shellUrl)) return;
  await cache.addAll([shellUrl, ...assetUrls]);
}

const reportFailure = (message: string) => (error: unknown) => {
  console.error(message, error);
};

export function useServiceWorker(): void {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    // Read as a literal `process.env.NEXT_PUBLIC_X` expression, the only form Next's static export inlines.
    const build = process.env.NEXT_PUBLIC_BUILD_ID ?? '';
    // Read before registering: the redirect to the sign-in page can change the address meanwhile.
    const { origin, pathname } = window.location;
    // A new script URL per build installs a new worker, whose activation deletes the old build's cache.
    navigator.serviceWorker
      .register(withBasePath(`/sw.js?build=${build}`), {
        scope: withBasePath('/'),
      })
      .then(
        () =>
          keepPageForOffline(build, { origin, pathname }).catch(
            reportFailure('Keeping the page for offline use failed:'),
          ),
        reportFailure('Service worker registration failed:'),
      );
  }, []);
}
