'use client';

import Icon, { IconType } from '../Icon';

export type ModelDownloadState =
  | { status: 'checking' }
  | { status: 'idle' }
  | { status: 'downloading'; loaded: number; total: number }
  | { status: 'ready' }
  | { status: 'failed' };

/** A model's download as one control in its setting's row: a gap while the cache is looked at, a button, the percent, then a tick; full words for screen readers. */
export function ModelDownloadControl({
  state,
  labels,
  testIds,
  onDownload,
}: {
  state: ModelDownloadState;
  labels: {
    download: string;
    progress: string;
    percent: string;
    ready: string;
  };
  testIds: { download: string; status: string };
  onDownload: () => void;
}) {
  const { status } = state;
  if (status === 'checking') {
    return <span className="h-9 w-9 shrink-0" aria-hidden="true" />;
  }
  const canDownload = status === 'idle' || status === 'failed';
  const { name, content, classes } = {
    downloadable: {
      name: labels.download,
      content: (
        <Icon icon={IconType.Download} className="h-4 w-4" aria-hidden="true" />
      ),
      classes: 'text-muted-foreground hover:bg-muted',
    },
    downloading: {
      name: labels.progress,
      content: labels.percent,
      classes: 'px-1 text-xs tabular-nums cursor-default',
    },
    ready: {
      name: labels.ready,
      content: (
        <Icon icon={IconType.Check} className="h-4 w-4" aria-hidden="true" />
      ),
      classes: 'text-primary cursor-default',
    },
  }[canDownload ? 'downloadable' : status];

  return (
    <>
      {/* One button throughout, never `disabled`: replacing or disabling it would drop the focus it was pressed with. */}
      <button
        type="button"
        data-testid={canDownload ? testIds.download : testIds.status}
        onClick={canDownload ? onDownload : undefined}
        aria-disabled={!canDownload}
        aria-label={name}
        title={name}
        className={`flex h-9 min-w-9 shrink-0 items-center justify-center rounded-sm transition-colors ${classes}`}
      >
        {content}
      </button>
      {/* Only the outcome: a live percent would queue an announcement for each one. */}
      <span role="status" className="sr-only">
        {status === 'ready' && labels.ready}
      </span>
    </>
  );
}
