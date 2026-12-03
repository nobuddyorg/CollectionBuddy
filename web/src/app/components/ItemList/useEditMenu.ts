import { useState } from 'react';

import { currentPhoto } from './editSession';
import type { SessionState } from './useEditSession';

/** Whether Edit's list of tools is out: from Edit until an edit or Undo changes the photo, so the result is not covered. */
export function useEditMenu(sessionState: SessionState) {
  const photoKey =
    sessionState.kind === 'open' ? currentPhoto(sessionState.session).key : 0;
  const [open, setOpen] = useState(true);
  const [seenKey, setSeenKey] = useState(photoKey);
  if (seenKey !== photoKey) {
    setSeenKey(photoKey);
    setOpen(false);
  }
  return { open, show: () => setOpen(true) };
}
