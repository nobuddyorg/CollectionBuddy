'use client';

import { useCallback, type Ref } from 'react';

/** The photo the viewer shows: the stored one by its signed URL, or an edit session's, still in memory. */
export type ShownPhoto = { key: string } & ({ url: string } | { blob: Blob });

/** An `<img>`'s source for `photo`: a blob gets an object URL for as long as the element shows it. */
export function usePhotoSource(photo: ShownPhoto): {
  src?: string;
  ref?: Ref<HTMLImageElement>;
} {
  const blob = 'blob' in photo ? photo.blob : null;
  // A ref with cleanup, which React 19 never calls with null, so each object URL is revoked with its image.
  const show = useCallback(
    (image: HTMLImageElement | null) => {
      const url = URL.createObjectURL(blob!);
      image!.src = url;
      return () => URL.revokeObjectURL(url);
    },
    [blob],
  );
  return 'url' in photo ? { src: photo.url } : { ref: show };
}
