'use client';

import { useI18n } from '../../i18n/useI18n';
import type { DownloadProgress } from '../../lib/fingerprint';

export type ModelDownload = DownloadProgress | 'none';

/** A download under way, or `null`: none, or already complete. */
export const runningDownload = (download: ModelDownload) =>
  download !== 'none' && download.loaded < download.total ? download : null;

export function DownloadBar({ download }: { download: DownloadProgress }) {
  const { t } = useI18n();
  return (
    <progress
      className="w-full accent-primary"
      aria-label={t('background_removal.download_label')}
      max={download.total}
      value={download.loaded}
    />
  );
}
