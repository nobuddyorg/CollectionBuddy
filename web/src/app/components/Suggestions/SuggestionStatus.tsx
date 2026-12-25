'use client';

import type { Translate } from '../../i18n/I18nProvider';
import { useI18n } from '../../i18n/useI18n';
import { DownloadBar, runningDownload } from '../Lookup/ModelDownload';
import type { Matches, Progress } from './suggestionChips';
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
    case 'photo_not_loaded':
      return t('suggestions.photo_not_loaded');
    case 'unreadable_photo':
      return t('suggestions.unreadable_photo');
    case 'not_compared':
      return t('suggestions.not_compared');
    case 'no_answer':
      return t('suggestions.no_answer');
  }
}

/** How asking for suggestions goes: under way, how many are left to pick from, none, what the form has already, and what failed. */
export function SuggestionStatus({
  sources,
  progress,
  matches,
}: {
  sources: SuggestionSources;
  progress: Progress;
  matches: Matches;
}) {
  const { t, tCount } = useI18n();
  const both = [sources.similar, sources.read];
  // Once, where one photo that would not load failed both.
  const failures = new Set(
    both.flatMap((source) =>
      source.kind === 'failed' ? [source.failure] : [],
    ),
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
    switch (progress.kind) {
      case 'pick':
        return tCount('suggestions.ready', { count: progress.count });
      case 'replace':
        return tCount('suggestions.replaces', { count: progress.count });
      case 'used':
        return t('suggestions.all_used');
      case 'held':
        return t('suggestions.nothing_new');
      case 'nothing':
        return answered && failures.size === 0 ? t('suggestions.nothing') : '';
    }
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
        {!anyWorking(sources) && matches.title && (
          <span className="block">{t('suggestions.title_matches')}</span>
        )}
        {!anyWorking(sources) && matches.place && (
          <span className="block">{t('suggestions.place_matches')}</span>
        )}
      </p>
      {download && <DownloadBar download={download} />}
      {[...failures].map((failure) => (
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
