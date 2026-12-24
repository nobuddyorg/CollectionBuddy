'use client';

import type { ReactNode } from 'react';

import { SUGGESTIONS_PER_DAY } from '../../data/suggestionsLeft';
import type { Translate } from '../../i18n/I18nProvider';
import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import { clockTime, type SuggestionQuota } from './suggestionQuota';

type SpentQuota = Extract<SuggestionQuota, { kind: 'spent' }>;

function leftText(t: Translate, quota: SuggestionQuota): string {
  if (quota.kind !== 'left') return '';
  const { owner, count } = quota;
  const limit = SUGGESTIONS_PER_DAY[owner];
  return owner === 'account'
    ? t('suggestions.account_left', { count, limit })
    : t('suggestions.everyone_left', { count, limit });
}

function spentText(t: Translate, { owner }: SpentQuota): string {
  const limit = SUGGESTIONS_PER_DAY[owner];
  return owner === 'account'
    ? t('suggestions.account_spent', { limit })
    : t('suggestions.everyone_spent', { limit });
}

/** How many are left today, or `spent`'s message in a frame of its own. */
function QuotaNote({
  id,
  padding,
  quota,
  spent,
}: {
  id?: string;
  /** Above and below the message. */
  padding: string;
  quota: SuggestionQuota;
  spent: (quota: SpentQuota) => ReactNode;
}) {
  const { t } = useI18n();
  return (
    <div id={id} data-testid="suggestions-quota">
      {quota.kind !== 'spent' && (
        // Holds its line while loading, and after a failed read, so nothing below moves.
        <p className="min-h-4 text-xs text-muted-foreground">
          {leftText(t, quota)}
        </p>
      )}
      {/* Always mounted: a live region inserted already filled is not reliably read. */}
      <div role="status">
        {quota.kind === 'spent' && (
          <div
            data-testid="suggestions-spent"
            className={`flex gap-2 rounded-sm border border-l-4 border-control-border border-l-accent bg-muted px-2 text-foreground ${padding}`}
          >
            <Icon
              icon={IconType.Info}
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0">{spent(quota)}</div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Beside Suggest: once the day is used up, whose it was, that no photo is sent until when, and what still works. */
export function FormQuotaNote({
  id,
  quota,
  similar,
}: {
  id: string;
  quota: SuggestionQuota;
  /** Whether the lookup is on, which goes on comparing. */
  similar: boolean;
}) {
  const { t, locale } = useI18n();
  return (
    <QuotaNote
      id={id}
      padding="py-2"
      quota={quota}
      spent={(day) => (
        <div className="space-y-1 text-sm">
          <p className="font-semibold">{t('suggestions.spent')}</p>
          <p>
            {spentText(t, day)}{' '}
            {t('suggestions.spent_until', {
              time: clockTime(day.startsAgain, locale),
            })}
          </p>
          {similar && <p>{t('suggestions.still_compares')}</p>}
          <p>{t('suggestions.fill_in_yourself')}</p>
        </div>
      )}
    />
  );
}

/** Under the setting, one line on a phone, whose screen the menu has to fit. */
export function MenuQuotaNote({ quota }: { quota: SuggestionQuota }) {
  const { t, locale } = useI18n();
  return (
    <QuotaNote
      padding="py-0.5"
      quota={quota}
      spent={({ startsAgain }) => (
        <p className="pt-0.5 text-xs font-semibold">
          {t('suggestions.spent_short', {
            time: clockTime(startsAgain, locale),
          })}
        </p>
      )}
    />
  );
}
