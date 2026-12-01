'use client';

import { useRef, useState } from 'react';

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
      source: Blob;
      adjustment: Adjustment;
      applying: boolean;
    };

type Adjusting = Extract<AdjustDraft, { kind: 'adjusting' }>;

const CLOSED: AdjustDraft = { kind: 'closed' };

/** Whether Apply has anything to apply: an untouched panel changes nothing. */
export function canApplyAdjustment(draft: AdjustDraft): draft is Adjusting {
  return (
    draft.kind === 'adjusting' &&
    !draft.applying &&
    !isUnadjusted(draft.adjustment)
  );
}

/** Brightness, contrast and saturation of the session's photo, from Adjust to Apply or Cancel: previewed only, until `apply` bakes them in. */
export function useAdjustDraft(onApply: (photo: PhotoUpload) => void) {
  const { t } = useI18n();
  const toast = useToast();
  const [draft, setDraft] = useState<AdjustDraft>(CLOSED);
  // A result that lands after Cancel or Escape must not become a step.
  const opened = useRef(0);

  const adjusting = (update: (draft: Adjusting) => Adjustment) =>
    setDraft((current) =>
      current.kind === 'adjusting' && !current.applying
        ? { ...current, adjustment: update(current) }
        : current,
    );

  const start = (image: ImageEntry, source: Blob) => {
    opened.current += 1;
    setDraft({
      kind: 'adjusting',
      image,
      source,
      adjustment: UNADJUSTED,
      applying: false,
    });
  };

  const set = (property: AdjustmentProperty, value: number) =>
    adjusting(({ adjustment }) =>
      withAdjusted(adjustment, { property, value }),
    );

  const reset = () => adjusting(() => UNADJUSTED);

  const cancel = () => {
    opened.current += 1;
    setDraft(CLOSED);
  };

  const apply = async () => {
    if (!canApplyAdjustment(draft)) return;
    const { source, adjustment } = draft;
    const attempt = opened.current;
    setDraft({ ...draft, applying: true });
    try {
      const adjusted = await adjustPhoto(source, adjustment);
      if (attempt === opened.current) onApply(adjusted);
    } catch (error: unknown) {
      toast.reportError('adjust photo', error, t('item_list.adjust_error'));
    } finally {
      if (attempt === opened.current) cancel();
    }
  };

  return { draft, start, set, reset, cancel, apply };
}

export type AdjustDraftApi = ReturnType<typeof useAdjustDraft>;
