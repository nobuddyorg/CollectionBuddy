'use client';

import { useState } from 'react';

import { downloadImageObject } from '../../data/images';
import type { PhotoUpload } from '../../data/photoType';
import { useI18n } from '../../i18n/useI18n';
import { adjustPhoto } from '../../lib/photoAdjust';
import {
  isUnadjusted,
  UNADJUSTED,
  withAdjusted,
  type Adjustment,
  type AdjustmentProperty,
} from '../../lib/photoAdjustment';
import { useToast } from '../Toast/ToastProvider';
import type { ImageEntry } from './types';

export type AdjustDraft =
  | { kind: 'closed' }
  | {
      kind: 'adjusting';
      image: ImageEntry;
      adjustment: Adjustment;
      saving: boolean;
    };

type Adjusting = Extract<AdjustDraft, { kind: 'adjusting' }>;

const CLOSED: AdjustDraft = { kind: 'closed' };

/** Whether Save has anything to save: an untouched panel stores nothing. */
export function canSaveAdjustment(draft: AdjustDraft): draft is Adjusting {
  return (
    draft.kind === 'adjusting' &&
    !draft.saving &&
    !isUnadjusted(draft.adjustment)
  );
}

/** One photo's brightness, contrast and saturation, from Adjust to Save or Cancel: previewed only, until `save` bakes them in. */
export function useAdjustDraft(
  onSave: (image: ImageEntry, photo: PhotoUpload) => Promise<void>,
) {
  const { t } = useI18n();
  const toast = useToast();
  const [draft, setDraft] = useState<AdjustDraft>(CLOSED);

  const adjusting = (update: (draft: Adjusting) => Adjustment) =>
    setDraft((current) =>
      current.kind === 'adjusting' && !current.saving
        ? { ...current, adjustment: update(current) }
        : current,
    );

  const start = (image: ImageEntry) =>
    setDraft({
      kind: 'adjusting',
      image,
      adjustment: UNADJUSTED,
      saving: false,
    });

  const set = (property: AdjustmentProperty, value: number) =>
    adjusting(({ adjustment }) =>
      withAdjusted(adjustment, { property, value }),
    );

  const reset = () => adjusting(() => UNADJUSTED);

  const cancel = () => setDraft(CLOSED);

  const save = async () => {
    if (!canSaveAdjustment(draft)) return;
    const { image, adjustment } = draft;
    setDraft({ ...draft, saving: true });
    try {
      const downloaded = await downloadImageObject(image.pathFull);
      if (downloaded.error) {
        toast.reportError(
          'adjust photo',
          downloaded.error,
          t('item_list.adjust_load_error'),
        );
        return;
      }
      let adjusted: PhotoUpload;
      try {
        adjusted = await adjustPhoto(downloaded.data, adjustment);
      } catch (error: unknown) {
        toast.reportError('adjust photo', error, t('item_list.adjust_error'));
        return;
      }
      await onSave(image, adjusted);
    } finally {
      setDraft(CLOSED);
    }
  };

  return { draft, start, set, reset, cancel, save };
}

export type AdjustDraftApi = ReturnType<typeof useAdjustDraft>;
