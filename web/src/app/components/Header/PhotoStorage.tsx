'use client';

import { useEffect, useId, useState } from 'react';

import {
  PHOTO_BYTES_PER_OWNER,
  readPhotoUsage,
  type PhotoUsage,
} from '../../data/photoUsage';
import { useI18n } from '../../i18n/useI18n';
import { mebibytes } from '../../lib/mebibytes';
import { PROGRESS_BAR } from '../ui/progressClasses';

type Usage =
  | { status: 'loading' }
  | { status: 'failed' }
  | { status: 'ready'; usage: PhotoUsage };

/** How much of the account's photo storage is used, read afresh each time the menu opens. */
export function PhotoStorage() {
  const { t, tCount } = useI18n();
  const headingId = useId();
  const [state, setState] = useState<Usage>({ status: 'loading' });

  useEffect(() => {
    void readPhotoUsage().then(({ data, error }) => {
      if (data === null) {
        console.error('reading the photo storage used failed', error);
        setState({ status: 'failed' });
        return;
      }
      setState({ status: 'ready', usage: data });
    });
  }, []);

  if (state.status === 'failed') {
    return (
      <p role="alert" className="px-3 pt-1.5 pb-1 text-xs text-destructive">
        {t('photo_storage.load_error')}
      </p>
    );
  }
  const usage = state.status === 'ready' ? state.usage : undefined;
  return (
    <div className="space-y-1 px-3 pt-1.5 pb-1 sm:pt-0">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span id={headingId}>{t('photo_storage.heading')}</span>
        <span
          data-testid="photo-storage-usage"
          className="text-muted-foreground"
        >
          {usage
            ? tCount('photo_storage.usage', {
                count: usage.photoCount,
                used: mebibytes(usage.usedBytes),
                limit: mebibytes(PHOTO_BYTES_PER_OWNER),
              })
            : t('common.loading')}
        </span>
      </div>
      {/* Without a value while loading: the bar is then indeterminate, and nothing moves when the figure arrives. */}
      <progress
        data-testid="photo-storage-bar"
        aria-labelledby={headingId}
        className={PROGRESS_BAR}
        max={PHOTO_BYTES_PER_OWNER}
        value={usage?.usedBytes}
      />
    </div>
  );
}
