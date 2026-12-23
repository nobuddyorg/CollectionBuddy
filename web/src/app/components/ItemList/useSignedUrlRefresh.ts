'use client';
import { useEffect, type RefObject } from 'react';

import { itemsDueForResigning } from './imageEntries';
import type { ImageEntry } from './types';

// Re-signs each photograph on screen before its own 1h signature expires, so a long-lived tab keeps its thumbnails.
export function useSignedUrlRefresh({
  imagesRef,
  pageItemIdsRef,
  refreshAllImages,
}: {
  imagesRef: RefObject<Record<string, ImageEntry[]>>;
  /** The entries on screen; a page left is re-signed when it is shown again. */
  pageItemIdsRef: RefObject<ReadonlySet<string>>;
  refreshAllImages: (itemIds: string[]) => Promise<void>;
}) {
  useEffect(() => {
    const maybeRefresh = () => {
      // Becoming visible fires the same event, so nothing is signed while nobody looks.
      if (document.hidden) return;
      void refreshAllImages(
        itemsDueForResigning({
          images: imagesRef.current,
          pageItemIds: pageItemIdsRef.current,
          now: Date.now(),
        }),
      );
    };
    const interval = setInterval(maybeRefresh, 60_000);
    document.addEventListener('visibilitychange', maybeRefresh);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', maybeRefresh);
    };
  }, [imagesRef, pageItemIdsRef, refreshAllImages]);
}
