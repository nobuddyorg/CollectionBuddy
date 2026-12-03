'use client';

import Icon, { IconType } from '../Icon';
import { downloadPercent } from './downloadPercent';

export type ModelDownloadState =
  | { status: 'idle' }
  | { status: 'downloading'; loaded: number; total: number }
  | { status: 'ready' }
  | { status: 'failed' };

const SLOT = 'flex h-9 min-w-9 shrink-0 items-center justify-center';

/** A model's download as one control in its setting's row: a button, the percent, then a tick; full words for screen readers. */
export function ModelDownloadControl({
  state,
  labels,
  testIds,
  onDownload,
}: {
  state: ModelDownloadState;
  labels: {
    download: string;
    progress: (percent: number) => string;
    percent: (percent: number) => string;
    ready: string;
  };
  testIds: { download: string; status: string };
  onDownload: () => void;
}) {
  if (state.status === 'ready') {
    return (
      <span
        role="status"
        data-testid={testIds.status}
        title={labels.ready}
        className={`${SLOT} text-primary`}
      >
        <Icon icon={IconType.Check} className="h-4 w-4" aria-hidden="true" />
        <span className="sr-only">{labels.ready}</span>
      </span>
    );
  }
  if (state.status === 'downloading') {
    const percent = downloadPercent(state);
    return (
      <span
        role="status"
        data-testid={testIds.status}
        className={`${SLOT} px-1 text-xs tabular-nums`}
      >
        <span aria-hidden="true">{labels.percent(percent)}</span>
        <span className="sr-only">{labels.progress(percent)}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      data-testid={testIds.download}
      onClick={onDownload}
      aria-label={labels.download}
      title={labels.download}
      className={`${SLOT} rounded-sm text-muted-foreground hover:bg-muted transition-colors`}
    >
      <Icon icon={IconType.Download} className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
