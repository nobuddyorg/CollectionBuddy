'use client';

import { useI18n } from '../../i18n/useI18n';
import { Preview } from '../BackgroundRemoval/PhotoPreview';
import { downloadPercent } from '../BackgroundRemoval/downloadPercent';
import CenteredModal from '../CenteredModal';
import { buttonClasses, filledButtonClasses } from '../ui/buttonClasses';
import { IndexPanel } from './IndexPanel';
import { LookupPicker } from './LookupPicker';
import { LookupResults, type OpenEntry } from './LookupResults';
import { useLookup, type LookupState } from './useLookup';

function WorkingStatus({
  state,
}: {
  state: Extract<LookupState, { kind: 'working' }>;
}) {
  const { t } = useI18n();
  const { download } = state;
  const downloading = download !== 'none' && download.loaded < download.total;
  return (
    <p role="status" data-testid="lookup-working" className="text-sm">
      {downloading
        ? t('lookup.downloading', { percent: downloadPercent(download) })
        : t('lookup.comparing')}
    </p>
  );
}

function LookupBody({
  canAdd,
  onOpen,
  onAddAsNew,
}: {
  canAdd: boolean;
  onOpen: (target: OpenEntry) => void;
  onAddAsNew: (photo: File) => void;
}) {
  const { t } = useI18n();
  const { state, lookUp, reset } = useLookup();

  if (state.kind === 'choosing') {
    return (
      <div data-testid="lookup" className="space-y-4">
        <p className="text-sm">{t('lookup.intro')}</p>
        <LookupPicker onPick={(photo) => void lookUp(photo)} />
        <IndexPanel />
      </div>
    );
  }

  return (
    <div data-testid="lookup" className="space-y-4">
      <div className="mx-auto h-40 w-40 overflow-hidden rounded-sm bg-muted">
        <Preview
          blob={state.photo}
          alt={t('lookup.photo_alt')}
          testId="lookup-photo"
          className="h-full w-full object-cover"
        />
      </div>
      {state.kind === 'working' && <WorkingStatus state={state} />}
      {state.kind === 'failed' && (
        <p
          role="alert"
          data-testid="lookup-failed"
          className="text-sm text-destructive"
        >
          {t('lookup.failed')}
        </p>
      )}
      {state.kind === 'answered' && (
        <LookupResults
          result={state.answer.result}
          photoUrls={state.answer.photoUrls}
          onOpen={onOpen}
        />
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button
          type="button"
          data-testid="lookup-again"
          onClick={reset}
          className={buttonClasses()}
        >
          {state.kind === 'working' ? t('common.cancel') : t('lookup.again')}
        </button>
        {canAdd && state.kind !== 'working' && (
          <button
            type="button"
            data-testid="lookup-add-new"
            onClick={() => onAddAsNew(state.photo)}
            className={filledButtonClasses('primary')}
          >
            {t('lookup.add_as_new')}
          </button>
        )}
      </div>
    </div>
  );
}

/** "Do I already have this?": the photo is fingerprinted on this device and only its fingerprint is compared. */
export default function LookupDialog({
  onClose,
  canAdd,
  onOpenEntry,
  onAddAsNew,
}: {
  onClose: () => void;
  /** Whether the open collection takes a new entry; a viewer's does not. */
  canAdd: boolean;
  onOpenEntry: (target: OpenEntry) => void;
  onAddAsNew: (photo: File) => void;
}) {
  const { t } = useI18n();
  return (
    // Mounted only while open, so closing it abandons a lookup or an indexing run under way.
    <CenteredModal
      open
      onOpenChange={onClose}
      title={t('lookup.title')}
      closeOnBackdrop={false}
      size="full-on-phone"
    >
      <LookupBody
        canAdd={canAdd}
        onOpen={(target) => {
          onClose();
          onOpenEntry(target);
        }}
        onAddAsNew={(photo) => {
          onClose();
          onAddAsNew(photo);
        }}
      />
    </CenteredModal>
  );
}
