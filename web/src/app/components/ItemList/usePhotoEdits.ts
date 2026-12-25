'use client';

import type { PhotoUpload } from '../../data/photoType';
import type { Size } from '../../lib/cutoutImage';
import { currentPhoto } from './editSession';
import type { ShownPhoto } from './shownPhoto';
import type { ImageEntry } from './types';
import { useAdjustDraft, type AdjustDraft } from './useAdjustDraft';
import { useEditSession, type SessionState } from './useEditSession';
import { useManualCrop, type ManualCrop } from './useManualCrop';
import { useRotationDraft, type RotationDraft } from './useRotationDraft';
import { useStoredEdit, type StoredEdit } from './useStoredEdit';

/** Each tool's draft, as far as it concerns the shown photo. */
export type OpenEdits = {
  draft: RotationDraft;
  edit: StoredEdit;
  crop: ManualCrop;
  adjustDraft: AdjustDraft;
};

/** The shown photo's edit session, and the tools that work on it: each open only on the photo it was started on. */
export function usePhotoEdits({
  current,
  onSave,
}: {
  current: ImageEntry | null;
  onSave: (image: ImageEntry, photo: PhotoUpload) => Promise<boolean>;
}) {
  const session = useEditSession(onSave);
  const rotation = useRotationDraft(session.apply);
  const storedEdit = useStoredEdit(session.apply);
  const manualCrop = useManualCrop(session.apply);
  const adjust = useAdjustDraft(session.apply);
  const isShown = (image: ImageEntry) => image.id === current?.id;
  const sessionState: SessionState =
    session.state.kind !== 'closed' && isShown(session.state.image)
      ? session.state
      : { kind: 'closed' };
  const open: OpenEdits = {
    draft:
      rotation.draft.kind === 'editing' && isShown(rotation.draft.image)
        ? rotation.draft
        : { kind: 'closed' },
    edit:
      storedEdit.edit.kind !== 'closed' && isShown(storedEdit.edit.image)
        ? storedEdit.edit
        : { kind: 'closed' },
    crop:
      manualCrop.crop.kind === 'framing' && isShown(manualCrop.crop.image)
        ? manualCrop.crop
        : { kind: 'closed' },
    adjustDraft:
      adjust.draft.kind === 'adjusting' && isShown(adjust.draft.image)
        ? adjust.draft
        : { kind: 'closed' },
  };
  // A tool's own panel is up: Escape or a tap ends the tool, not the session.
  const toolOpen =
    open.draft.kind === 'editing' ||
    open.edit.kind !== 'closed' ||
    open.crop.kind !== 'closed' ||
    open.adjustDraft.kind !== 'closed';
  const cancelTools = () => {
    rotation.cancel();
    storedEdit.cancel();
    manualCrop.cancel();
    adjust.cancel();
  };
  const source = () =>
    sessionState.kind === 'open'
      ? currentPhoto(sessionState.session).blob
      : null;
  // Each starts on the session's photo as it is now; without an open session there is nothing to start on.
  const startOn =
    (start: (image: ImageEntry, blob: Blob) => void) => (image: ImageEntry) => {
      const blob = source();
      if (blob) start(image, blob);
    };
  const tools = {
    removeBackground: startOn(
      (image, blob) =>
        void storedEdit.start(image, { tool: 'cut-out', source: blob }),
    ),
    cropToItem: startOn(
      (image, blob) =>
        void storedEdit.start(image, { tool: 'crop', source: blob }),
    ),
    rotate: startOn((image, blob) => void rotation.start(image, blob)),
    adjust: startOn(adjust.start),
    cropByHand: (image: ImageEntry, size: Size) =>
      startOn((shown, blob) => {
        storedEdit.cancel();
        manualCrop.start(shown, { size, source: blob });
      })(image),
  };
  /** Ends the session and its tools, asking first where edits would be lost; whether it ended. */
  const leave = async () => {
    if (!(await session.leave())) return false;
    cancelTools();
    return true;
  };
  return {
    session,
    sessionState,
    rotation,
    storedEdit,
    manualCrop,
    adjust,
    open,
    toolOpen,
    cancelTools,
    tools,
    leave,
  };
}

/** What the viewer shows of `image`: the session's photo once an edit changed it, else the stored one. */
export function shownPhotoOf(
  image: ImageEntry,
  state: SessionState,
): ShownPhoto {
  const photo = state.kind === 'open' ? currentPhoto(state.session) : null;
  // The stored photo is key 0: an unchanged session shows it by its signed URL.
  if (photo === null || photo.key === 0) {
    return { key: image.pathFull, url: image.urlFull ?? '' };
  }
  return { key: `${image.pathFull}#${photo.key}`, blob: photo.blob };
}

/** Room under the photo for the bottom bar, or the open panel, plus safe area. */
export function bottomReserve(
  { draft, edit, crop, adjustDraft }: OpenEdits,
  sessionState: SessionState,
): string {
  if (adjustDraft.kind === 'adjusting') {
    return 'pb-[calc(18rem+env(safe-area-inset-bottom))] sm:pb-[calc(14.5rem+env(safe-area-inset-bottom))]';
  }
  if (crop.kind === 'framing') {
    // Half a corner handle more than the panel: one at the photo's edge must stay in reach.
    return 'pb-[calc(14rem+env(safe-area-inset-bottom))]';
  }
  if (draft.kind === 'editing') {
    return 'pb-[calc(12rem+env(safe-area-inset-bottom))]';
  }
  if (edit.kind !== 'closed') {
    return 'pb-[calc(9rem+env(safe-area-inset-bottom))]';
  }
  if (sessionState.kind !== 'closed') {
    return 'pb-[calc(9rem+env(safe-area-inset-bottom))] sm:pb-[calc(6.5rem+env(safe-area-inset-bottom))]';
  }
  return 'pb-[calc(3.5rem+env(safe-area-inset-bottom))]';
}
