import { useEffect } from 'react';

/** Fetches a photo before it is shown, so paging to it finds it in the browser's cache. */
export function usePreloadedPhoto(url: string | undefined) {
  useEffect(() => {
    if (!url) return;
    const photo = new Image();
    // As on the viewer's own img: a copy cached under another CORS mode would be fetched again.
    photo.crossOrigin = 'anonymous';
    photo.src = url;
  }, [url]);
}
