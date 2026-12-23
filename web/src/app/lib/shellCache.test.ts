import { describe, expect, it } from 'vitest';

import { shellUrls } from './shellCache';

const page = {
  origin: 'https://example.test',
  pathname: '/CollectionBuddy/',
  search: '?code=secret',
};
const asset = (name: string) =>
  `https://example.test/CollectionBuddy/_next/static/${name}`;

describe('shellUrls', () => {
  it('names the page by its address alone, never with the code a sign-in lands with', () => {
    expect(shellUrls(page, [])).toEqual({
      shellUrl: 'https://example.test/CollectionBuddy/',
      assetUrls: [],
    });
  });

  it("keeps this site's hashed files, and nothing else the page loaded", () => {
    const { assetUrls } = shellUrls(page, [
      asset('chunks/1.js'),
      'https://example.test/CollectionBuddy/site.webmanifest',
      'https://example.supabase.co/_next/static/1.js',
      asset('media/font.woff2'),
    ]);

    expect(assetUrls).toEqual([
      asset('chunks/1.js'),
      asset('media/font.woff2'),
    ]);
  });

  // Cache.addAll() rejects the whole list when one address is in it twice.
  it('names a file the page loaded twice only once', () => {
    const { assetUrls } = shellUrls(page, [
      asset('chunks/1.js'),
      asset('chunks/1.js'),
    ]);

    expect(assetUrls).toEqual([asset('chunks/1.js')]);
  });
});
