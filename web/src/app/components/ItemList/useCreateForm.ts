'use client';

import { useCallback, useState } from 'react';

import { useBeforeUnloadGuard } from '../../lib/useBeforeUnloadGuard';
import { useGuardedModalClose } from '../../lib/useGuardedModalClose';
import { useSyncedRef } from '../../lib/useSyncedRef';

const NO_PHOTOS: File[] = [];

/** One opening of the new-entry form; its identity tells a create finishing late whose form is open now. */
type Opening = { photos: File[] };

/** The new-entry form's dialog. `onCreated` gets the entry's id and the photos its form held. */
export function useCreateForm(
  onCreated: (entry: { id: string; photos: File[] }) => void,
) {
  const [opening, setOpening] = useState<Opening | null>(null);
  const [isDirty, setDirty] = useState(false);
  const latestOnCreated = useSyncedRef(onCreated);

  const photos = opening?.photos ?? NO_PHOTOS;
  const close = useCallback(() => setOpening(null), []);
  const discard = useCallback(() => setDirty(false), []);
  const hasUnsavedWork = isDirty || photos.length > 0;
  // The form looks like a page on a phone, where Back would drop everything unasked; Safari on iOS never asks.
  useBeforeUnloadGuard(opening !== null && hasUnsavedWork);
  const guardedClose = useGuardedModalClose({
    isDirty: hasUnsavedWork,
    onClose: close,
    onDiscard: discard,
  });

  const handleCreated = useCallback(
    (id: string) => {
      // Discarded and opened again while this create ran: the newer form, and what was typed in it, stays.
      setOpening((current) => (current === opening ? null : current));
      latestOnCreated.current({ id, photos });
    },
    [opening, photos, latestOnCreated],
  );

  return {
    isOpen: opening !== null,
    photos,
    /** With a lookup's photo to carry into the entry, or none; closing the form drops it. */
    open: (withPhotos = NO_PHOTOS) => setOpening({ photos: withPhotos }),
    /** Replaces the photos the entry will get; the form keeps still while it saves, so no create finishes with others. */
    setPhotos: (nextPhotos: File[]) => setOpening({ photos: nextPhotos }),
    guardedClose,
    setDirty,
    handleCreated,
  };
}
