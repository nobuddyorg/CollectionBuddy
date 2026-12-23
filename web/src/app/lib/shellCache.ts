/** What sw.js puts before the build in the name of each build's cache. */
export const BUILD_CACHE_PREFIX = 'collectionbuddy-';

/** The page's own address, without the `?code=` a sign-in lands with, and the hashed files it loaded: all it needs to open offline. */
export function shellUrls(
  { origin, pathname }: Pick<Location, 'origin' | 'pathname'>,
  loadedUrls: readonly string[],
): { shellUrl: string; assetUrls: string[] } {
  const assetUrls = loadedUrls.filter(
    (url) => url.startsWith(`${origin}/`) && url.includes('/_next/static/'),
  );
  return {
    shellUrl: `${origin}${pathname}`,
    // Cache.addAll() rejects a list that names one address twice.
    assetUrls: [...new Set(assetUrls)],
  };
}
