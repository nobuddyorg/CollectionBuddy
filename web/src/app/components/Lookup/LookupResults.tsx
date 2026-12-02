'use client';

import type { SimilarEntry } from '../../data/fingerprints';
import type { Translate } from '../../i18n/I18nProvider';
import { useI18n } from '../../i18n/useI18n';
import { buttonClasses } from '../ui/buttonClasses';
import { shownPath, type LookupResult } from './lookupResult';

/** Where "Open" takes the person: the entry's collection, searched for its title. */
export type OpenEntry = { categoryId: string; title: string };

function MatchCard({
  entry,
  photoUrl,
  onOpen,
}: {
  entry: SimilarEntry;
  photoUrl: string | undefined;
  onOpen: (target: OpenEntry) => void;
}) {
  const { t } = useI18n();
  const categoryId = entry.category_id;
  return (
    <li
      data-testid="lookup-match"
      className="flex items-center gap-3 rounded-sm bg-card p-2 ring-1 ring-border"
    >
      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-sm bg-muted">
        {photoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- the static export is unoptimized
          <img src={photoUrl} alt="" className="h-full w-full object-cover" />
        )}
      </div>
      <div className="min-w-0 flex-1 space-y-0.5">
        <p data-testid="lookup-match-title" className="truncate font-medium">
          {entry.title}
        </p>
        {entry.category_name && (
          <p className="truncate text-xs text-muted-foreground">
            {entry.category_name}
          </p>
        )}
        {entry.place && (
          <p className="truncate text-xs text-muted-foreground">
            {entry.place}
          </p>
        )}
      </div>
      {categoryId && (
        <button
          type="button"
          data-testid="lookup-open"
          aria-label={t('lookup.open_entry', { title: entry.title })}
          onClick={() => onOpen({ categoryId, title: entry.title })}
          className={buttonClasses('shrink-0')}
        >
          {t('lookup.open')}
        </button>
      )}
    </li>
  );
}

function heading(t: Translate, kind: LookupResult['kind']) {
  if (kind === 'strong') return t('lookup.result_strong');
  if (kind === 'similar') return t('lookup.result_similar');
  return t('lookup.result_nothing');
}

/** One of three answers, worded "looks like": the model cannot tell two coins of one type apart. */
export function LookupResults({
  result,
  photoUrls,
  onOpen,
}: {
  result: LookupResult;
  photoUrls: Record<string, string>;
  onOpen: (target: OpenEntry) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="space-y-3">
      <p
        role="status"
        data-testid="lookup-result"
        data-result={result.kind}
        className="text-sm font-medium"
      >
        {heading(t, result.kind)}
      </p>
      {result.kind !== 'nothing' && (
        <ul className="space-y-2">
          {result.matches.map((entry) => (
            <MatchCard
              key={entry.item_id}
              entry={entry}
              photoUrl={photoUrls[shownPath(entry)]}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
