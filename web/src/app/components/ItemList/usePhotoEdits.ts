'use client';

import type { PhotoUpload } from '../../data/photoType';
import type { ImageEntry } from './types';
import { useAdjustDraft, type AdjustDraft } from './useAdjustDraft';
import { useManualCrop, type ManualCrop } from './useManualCrop';
import {
  useRotationDraft,
  type RotationDraft,
  type RotationEdit,
} from './useRotationDraft';
import { useStoredEdit, type StoredEdit } from './useStoredEdit';

/** Each tool's draft, as far as it concerns the shown photo. */
export type OpenEdits = {
  draft: RotationDraft;
  edit: StoredEdit;
  crop: ManualCrop;
  adjustDraft: AdjustDraft;
};

/** The viewer's edit tools, each open only on the photo it was started on: a delete or a closed viewer leaves it behind. */
export function usePhotoEdits({
  current,
  onRotate,
  onEdit,
}: {
  current: ImageEntry | null;
  onRotate: (image: ImageEntry, edit: RotationEdit) => Promise<void>;
  onEdit: (image: ImageEntry, photo: PhotoUpload) => Promise<void>;
}) {
  const rotation = useRotationDraft(onRotate);
  const storedEdit = useStoredEdit(onEdit);
  const manualCrop = useManualCrop(onEdit);
  const adjust = useAdjustDraft(onEdit);
  const isShown = (image: ImageEntry) => image.id === current?.id;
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
  // Any tool holds the viewer: no paging, and Escape or a tap ends the tool, not the viewer.
  const editing =
    open.draft.kind === 'editing' ||
    open.edit.kind !== 'closed' ||
    open.crop.kind !== 'closed' ||
    open.adjustDraft.kind !== 'closed';
  const cancel = () => {
    rotation.cancel();
    storedEdit.cancel();
    manualCrop.cancel();
    adjust.cancel();
  };
  return { rotation, storedEdit, manualCrop, adjust, open, editing, cancel };
}

/** Room under the photo for the bottom bar, or the open tool's panel, plus safe area. */
export function bottomReserve({
  draft,
  edit,
  crop,
  adjustDraft,
}: OpenEdits): string {
  if (adjustDraft.kind === 'adjusting') {
    return 'pb-[calc(14rem+env(safe-area-inset-bottom))]';
  }
  if (draft.kind === 'editing' || crop.kind === 'framing') {
    return 'pb-[calc(12rem+env(safe-area-inset-bottom))]';
  }
  if (edit.kind !== 'closed') {
    return 'pb-[calc(9rem+env(safe-area-inset-bottom))]';
  }
  return 'pb-[calc(3.5rem+env(safe-area-inset-bottom))]';
}
