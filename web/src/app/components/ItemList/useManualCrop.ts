'use client';

import { useRef, useState } from 'react';

import type { PhotoUpload } from '../../data/photoType';
import { useI18n } from '../../i18n/useI18n';
import type { Box, Size } from '../../lib/cutoutImage';
import {
  initialFrame,
  lockedFrame,
  movedFrame,
  pixelBox,
  resizedFrame,
  type Corner,
  type Shift,
} from '../../lib/manualCropFrame';
import { cropPhotoToFrame } from '../../lib/photoFrameCrop';
import { useToast } from '../Toast/ToastProvider';
import type { ImageEntry } from './types';

export type ManualCrop =
  | { kind: 'closed' }
  /** `frame` is in the session photo's own pixels, `size` its size, `source` its bytes. */
  | {
      kind: 'framing';
      image: ImageEntry;
      source: Blob;
      size: Size;
      frame: Box;
      locked: boolean;
      applying: boolean;
    };

type Framing = Extract<ManualCrop, { kind: 'framing' }>;

const CLOSED: ManualCrop = { kind: 'closed' };

// Locked to the card's 4:3 from the start: a crop made for the cover should show whole on it.
const STARTS_LOCKED = true;

/** A crop drawn by hand over the session's photo, from its button to Apply or Cancel; nothing changes until `apply`. */
export function useManualCrop(onApply: (photo: PhotoUpload) => void) {
  const { t } = useI18n();
  const toast = useToast();
  const [crop, setCrop] = useState<ManualCrop>(CLOSED);
  // A result that lands after Cancel or Escape must not become a step.
  const opened = useRef(0);

  const reframe = (next: (framing: Framing) => Box) =>
    setCrop((current) =>
      current.kind === 'framing' && !current.applying
        ? { ...current, frame: next(current) }
        : current,
    );

  const start = (
    image: ImageEntry,
    { size, source }: { size: Size; source: Blob },
  ) => {
    opened.current += 1;
    setCrop({
      kind: 'framing',
      image,
      source,
      size,
      frame: initialFrame(size, STARTS_LOCKED),
      locked: STARTS_LOCKED,
      applying: false,
    });
  };

  const move = (from: Box, by: Shift) =>
    reframe(({ size }) => movedFrame(from, by, size));

  const resize = (from: Box, corner: Corner, by: Shift) =>
    reframe(({ size, locked }) =>
      resizedFrame(from, { corner, by, size, locked }),
    );

  const toggleLock = () =>
    setCrop((current) => {
      if (current.kind !== 'framing' || current.applying) return current;
      const locked = !current.locked;
      const frame = locked ? lockedFrame(current.frame) : current.frame;
      return { ...current, locked, frame };
    });

  const cancel = () => {
    opened.current += 1;
    setCrop(CLOSED);
  };

  const apply = async () => {
    if (crop.kind !== 'framing' || crop.applying) return;
    const { source, frame, size } = crop;
    const attempt = opened.current;
    setCrop({ ...crop, applying: true });
    try {
      const cropped = await cropPhotoToFrame(source, pixelBox(frame, size));
      if (attempt === opened.current) onApply(cropped);
    } catch (error: unknown) {
      toast.reportError('crop photo', error, t('item_list.crop_error'));
    } finally {
      if (attempt === opened.current) cancel();
    }
  };

  return { crop, start, move, resize, toggleLock, cancel, apply };
}

export type ManualCropApi = ReturnType<typeof useManualCrop>;
