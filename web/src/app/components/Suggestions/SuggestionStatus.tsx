'use client';

import type { Translate } from '../../i18n/I18nProvider';
import { useI18n } from '../../i18n/useI18n';
import { DownloadBar, runningDownload } from '../Lookup/ModelDownload';
import type {
  SourceFailure,
  SourceState,
  SuggestionSources,
} from './useSuggestions';

const isWorking = ({ kind }: SourceState) => kind === 'working';

export const anyWorking = ({ similar, read }: SuggestionSources) =>
  isWorking(similar) || isWorking(read);

function failureText(t: Translate, failure: SourceFailure): string {
  switch (failure) {
    case 'unavailable':
      return t('suggestions.unavailable');
    case 'unreadable_photo':
      return t('suggestions.unreadable_photo');
    case 'not_compared':
      return t('suggestions.not_compared');
    case 'no_answer':
      return t('suggestions.no_answer');
  }
}

/** How asking for suggestions goes: under way, how many are left to pick from, none, and what failed. */
export function SuggestionStatus({
  sources,
  offered,
  left,
}: {
  sources: SuggestionSources;
  /** Suggestions there were, whether or not the form took them; several names for a title are one. */
  offered: number;
  /** Suggestions the form has not taken yet. */
  left: number;
}) {
  const { t, tCount } = useI18n();
  const both = [sources.similar, sources.read];
  const failures = both.flatMap((source) =>
    source.kind === 'failed' ? [source.failure] : [],
  );
  const answered = both.some(({ kind }) => kind === 'answered');

  // The lookup's own model, on its first use on this device.
  const download =
    sources.similar.kind === 'working'
      ? runningDownload(sources.similar.download)
      : null;

  const statusText = () => {
    if (download) return t('lookup.downloading');
    if (anyWorking(sources)) return t('suggestions.working');
    if (left > 0) return tCount('suggestions.ready', { count: left });
    if (offered > 0) return t('suggestions.all_used');
    if (answered && failures.length === 0) return t('suggestions.nothing');
    return '';
  };

  return (
    <>
      {/* Always mounted: a live region inserted already filled is not reliably read. */}
      <p
        role="status"
        data-testid="suggestions-status"
        className="text-sm empty:sr-only"
      >
        {statusText()}
      </p>
      {download && <DownloadBar download={download} />}
      {failures.map((failure) => (
        <p
          key={failure}
          role="alert"
          data-testid="suggestions-failure"
          className="text-sm text-destructive"
        >
          {failureText(t, failure)}
        </p>
      ))}
    </>
  );
}
