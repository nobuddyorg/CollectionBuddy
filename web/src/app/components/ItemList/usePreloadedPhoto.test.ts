// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { usePreloadedPhoto } from './usePreloadedPhoto';

/** Each photo asked for, with the CORS mode set by then: a mode set after `src` comes too late. */
let requests: { url: string; crossOrigin: string | undefined }[] = [];

beforeEach(() => {
  requests = [];
  vi.stubGlobal(
    'Image',
    class {
      crossOrigin: string | undefined;
      set src(url: string) {
        requests.push({ url, crossOrigin: this.crossOrigin });
      }
    },
  );
});

afterEach(() => vi.unstubAllGlobals());

describe('usePreloadedPhoto', () => {
  it('asks for the photo once, without credentials, as the viewer will', () => {
    const { rerender } = renderHook(() => usePreloadedPhoto('/b.webp'));
    rerender();

    expect(requests).toEqual([{ url: '/b.webp', crossOrigin: 'anonymous' }]);
  });

  it('asks for nothing until there is a photo to ask for, then for each new one', () => {
    const { rerender } = renderHook(({ url }) => usePreloadedPhoto(url), {
      initialProps: { url: undefined as string | undefined },
    });
    expect(requests).toEqual([]);

    rerender({ url: '/b.webp' });
    rerender({ url: '/c.webp' });

    expect(requests.map(({ url }) => url)).toEqual(['/b.webp', '/c.webp']);
  });
});
