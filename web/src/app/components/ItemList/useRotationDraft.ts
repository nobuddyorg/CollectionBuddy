'use client';

import { useRef, useState } from 'react';

import type { PhotoUpload } from '../../data/photoType';
import { useI18n } from '../../i18n/useI18n';
import {
  inspectForRotation,
  rotatePhoto,
  type PhotoInspection,
} from '../../lib/photoRotation';
import {
  isUnturned,
  NO_ROTATION,
  totalDegrees,
  turnedBy,
  withAngle,
  type Rotation,
} from '../../lib/rotation';
import type { Straightening } from '../../lib/straighten';
import { useToast } from '../Toast/ToastProvider';
import type { ImageEntry } from './types';

/** The photo is read and inspected while the collector already turns it; only then can it be saved. */
type Inspection =
  | { kind: 'reading' }
  | { kind: 'ready'; source: Blob; inspection: PhotoInspection };

export type RotationDraft =
  | { kind: 'closed' }
  | {
      kind: 'editing';
      image: ImageEntry;
      rotation: Rotation;
      inspection: Inspection;
      applying: boolean;
    };

type Editing = Extract<RotationDraft, { kind: 'editing' }>;

const CLOSED: RotationDraft = { kind: 'closed' };

/** The straightening on offer: none until the photo is read, and none where its outline suggests nothing. */
export function straighteningOf(draft: Editing): Straightening {
  return draft.inspection.kind === 'ready'
    ? draft.inspection.inspection.straightening
    : { kind: 'none' };
}

type Ready = Editing & {
  inspection: Extract<Inspection, { kind: 'ready' }>;
};

/** Whether Apply has a turn to apply, and the bytes to turn. */
export function canApply(draft: RotationDraft): draft is Ready {
  return (
    draft.kind === 'editing' &&
    draft.inspection.kind === 'ready' &&
    !draft.applying &&
    !isUnturned(draft.rotation)
  );
}

/** One rotation of the session's photo, from Rotate to Apply or Cancel: previewed only, until `apply` turns it. */
export function useRotationDraft(onApply: (photo: PhotoUpload) => void) {
  const { t } = useI18n();
  const toast = useToast();
  const [draft, setDraft] = useState<RotationDraft>(CLOSED);
  // A photo read for a draft since cancelled, or replaced by another, must not land in the newer one.
  const opened = useRef(0);

  // Not memoized: handed straight to elements, which nothing memoizes.
  const editing = (update: (draft: Editing) => RotationDraft) =>
    setDraft((current) =>
      current.kind === 'editing' ? update(current) : current,
    );

  const start = async (image: ImageEntry, source: Blob) => {
    opened.current += 1;
    const attempt = opened.current;
    setDraft({
      kind: 'editing',
      image,
      rotation: NO_ROTATION,
      inspection: { kind: 'reading' },
      applying: false,
    });
    try {
      const inspection = await inspectForRotation(source);
      if (attempt !== opened.current) return;
      editing((current) => ({
        ...current,
        inspection: { kind: 'ready', source, inspection },
      }));
    } catch (error: unknown) {
      if (attempt !== opened.current) return;
      setDraft(CLOSED);
      toast.reportError(
        'inspect photo for rotation',
        error,
        t('item_list.rotate_error'),
      );
    }
  };

  const cancel = () => {
    opened.current += 1;
    setDraft(CLOSED);
  };

  const turn = (quarters: 1 | -1) =>
    editing((current) => ({
      ...current,
      rotation: turnedBy(current.rotation, quarters),
    }));

  const setAngle = (angle: number) =>
    editing((current) => ({
      ...current,
      rotation: withAngle(current.rotation, angle),
    }));

  const reset = () =>
    editing((current) => ({ ...current, rotation: NO_ROTATION }));

  const apply = async () => {
    if (!canApply(draft)) return;
    const { rotation, inspection } = draft;
    const attempt = opened.current;
    editing((current) => ({ ...current, applying: true }));
    try {
      const rotated = await rotatePhoto(
        inspection.source,
        totalDegrees(rotation),
      );
      if (attempt === opened.current) onApply(rotated);
    } catch (error: unknown) {
      toast.reportError('rotate image', error, t('item_list.rotate_error'));
    } finally {
      if (attempt === opened.current) cancel();
    }
  };

  return { draft, start, cancel, turn, setAngle, reset, apply };
}

export type RotationDraftApi = ReturnType<typeof useRotationDraft>;
