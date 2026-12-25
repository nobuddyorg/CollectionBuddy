'use client';

import { useRef, useState } from 'react';

import type { Translate } from '../../i18n/I18nProvider';
import { useI18n } from '../../i18n/useI18n';
import { Preview } from '../BackgroundRemoval/PhotoPreview';
import CenteredModal from '../CenteredModal';
import {
  buttonClasses,
  filledButtonClasses,
  WRAPPING_BUTTON_ROW,
} from '../ui/buttonClasses';
import { IndexPanel } from './IndexPanel';
import { LookupPicker } from './LookupPicker';
import { LookupResults, type OpenEntry } from './LookupResults';
import type { LookupResult } from './lookupResult';
import type { LookupAnswer } from './lookupRuntime';
import { DownloadBar, runningDownload } from './ModelDownload';
import { unindexedLeft, useBackfill, type Backfill } from './useBackfill';
import { useKeptFocus } from './useKeptFocus';
import { useLookup, type LookupState } from './useLookup';

const downloadOf = (state: LookupState) =>
  state.kind === 'working' ? runningDownload(state.download) : null;

function resultText(t: Translate, kind: LookupResult['kind']) {
  if (kind === 'strong') return t('lookup.result_strong');
  if (kind === 'similar') return t('lookup.result_similar');
  return t('lookup.result_nothing');
}

/** The one live region from choosing to the answer: always mounted, since one inserted already filled is not reliably read. */
function LookupStatus({ state }: { state: LookupState }) {
  const { t } = useI18n();
  if (state.kind === 'working') {
    return (
      <p role="status" data-testid="lookup-working" className="text-sm">
        {downloadOf(state) ? t('lookup.downloading') : t('lookup.comparing')}
      </p>
    );
  }
  if (state.kind === 'answered') {
    // "Looks like", never certain: the model cannot tell two coins of one type apart.
    const { kind } = state.answer.result;
    return (
      <p
        role="status"
        data-testid="lookup-result"
        data-result={kind}
        className="text-sm font-medium"
      >
        {resultText(t, kind)}
      </p>
    );
  }
  return <p role="status" className="sr-only" />;
}

function Choosing({
  onPick,
  backfill,
}: {
  onPick: (photo: File) => void;
  backfill: Backfill;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <p className="text-sm">{t('lookup.intro')}</p>
      <LookupPicker onPick={onPick} />
      <IndexPanel backfill={backfill} />
    </div>
  );
}

function Answer({
  answer: { result, photoUrls },
  unindexed,
  onOpen,
}: {
  answer: LookupAnswer;
  unindexed: number;
  onOpen: (target: OpenEntry) => void;
}) {
  const { tCount } = useI18n();
  // The most there were since the answer: it never saw them, even once a run has indexed them.
  const [missed, setMissed] = useState(unindexed);
  if (unindexed > missed) setMissed(unindexed);
  return (
    <>
      {result.kind !== 'strong' && missed > 0 && (
        <p data-testid="lookup-unindexed" className="text-xs">
          {tCount('lookup.index_missing', { count: missed })}
        </p>
      )}
      {result.kind !== 'nothing' && (
        <LookupResults
          matches={result.matches}
          photoUrls={photoUrls}
          onOpen={onOpen}
        />
      )}
    </>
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
  // Held here, not in the panel that shows it, so choosing a photo leaves a run going.
  const backfill = useBackfill();
  const body = useRef<HTMLDivElement>(null);
  useKeptFocus(state.kind, body);
  const download = downloadOf(state);

  return (
    <div
      ref={body}
      tabIndex={-1}
      data-testid="lookup"
      className="space-y-4 outline-none"
    >
      {state.kind === 'choosing' ? (
        <Choosing onPick={(photo) => void lookUp(photo)} backfill={backfill} />
      ) : (
        <div className="mx-auto h-40 w-40 overflow-hidden rounded-sm bg-muted">
          <Preview
            blob={state.photo}
            alt={t('lookup.photo_alt')}
            testId="lookup-photo"
            className="h-full w-full object-cover"
          />
        </div>
      )}
      <LookupStatus state={state} />
      {download && <DownloadBar download={download} />}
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
        <Answer
          answer={state.answer}
          unindexed={unindexedLeft(backfill.state)}
          onOpen={onOpen}
        />
      )}
      {state.kind !== 'choosing' && (
        <div className={WRAPPING_BUTTON_ROW}>
          <button
            type="button"
            data-testid="lookup-again"
            onClick={reset}
            className={
              state.kind === 'failed'
                ? filledButtonClasses('primary')
                : buttonClasses()
            }
          >
            {state.kind === 'working' ? t('common.cancel') : t('lookup.again')}
          </button>
          {canAdd && state.kind !== 'working' && (
            <button
              type="button"
              data-testid="lookup-add-new"
              onClick={() => onAddAsNew(state.photo)}
              // After a failure the way on is another photo, not an entry with the one that could not be read.
              className={
                state.kind === 'failed'
                  ? buttonClasses()
                  : filledButtonClasses('primary')
              }
            >
              {t('lookup.add_as_new')}
            </button>
          )}
        </div>
      )}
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
