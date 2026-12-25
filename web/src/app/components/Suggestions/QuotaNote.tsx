'use client';

import type { ReactNode } from 'react';

import { SUGGESTIONS_PER_DAY } from '../../data/suggestionsLeft';
import type { Translate } from '../../i18n/I18nProvider';
import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import { BlockedText } from './BlockedText';
import { clockTime, type SuggestionQuota } from './suggestionQuota';
import type { SwitchState } from './suggestionSwitch';
import { isBlocked, type PermissionState } from './useSuggestionPermission';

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

/** Why no photo is sent right now. */
type Stop = { testId: string; text: ReactNode };

/** One line, or in its place why no photo is sent, in a frame of its own. */
function Note({
  id,
  padding,
  line,
  stop,
}: {
  id?: string;
  /** Above and below the framed message. */
  padding: string;
  line: ReactNode;
  stop?: Stop;
}) {
  return (
    <div id={id} data-testid="suggestions-quota">
      {!stop && (
        // Holds its line while loading, and after a failed read, so nothing below moves.
        <p className="min-h-4 text-xs text-muted-foreground">{line}</p>
      )}
      {/* Always mounted: a live region inserted already filled is not reliably read. */}
      <div role="status">
        {stop && (
          <div
            data-testid={stop.testId}
            className={`flex gap-2 rounded-sm border border-l-4 border-control-border border-l-accent bg-muted px-2 text-foreground ${padding}`}
          >
            <Icon
              icon={IconType.Info}
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div className="min-w-0">{stop.text}</div>
          </div>
        )}
      </div>
    </div>
  );
}

function SpentText({
  day,
  similar,
}: {
  day: SpentQuota;
  /** Whether the lookup is on, which goes on comparing. */
  similar: boolean;
}) {
  const { t, locale } = useI18n();
  return (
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
  );
}

/** Beside the button that asks: how many are left today, or why no photo is sent and what still works; a switch that is off outweighs a day used up. */
export function FormQuotaNote({
  id,
  permission,
  quota,
  similar,
}: {
  id: string;
  permission: PermissionState;
  quota: SuggestionQuota;
  similar: boolean;
}) {
  const { t } = useI18n();
  const stopped = (): Stop | undefined => {
    if (isBlocked(permission)) {
      return {
        testId: 'suggestions-blocked',
        text: <BlockedText blocker={permission} similar={similar} />,
      };
    }
    if (quota.kind === 'spent') {
      return {
        testId: 'suggestions-spent',
        text: <SpentText day={quota} similar={similar} />,
      };
    }
  };
  return (
    <Note id={id} padding="py-2" line={leftText(t, quota)} stop={stopped()} />
  );
}

/** That the setting could not be read, with a way to try again. */
function UnreadSetting({ onRetry }: { onRetry: () => void }) {
  const { t } = useI18n();
  return (
    <span role="alert" className="text-destructive">
      {t('suggestions.setting_unread')}{' '}
      <button
        type="button"
        data-testid="suggestions-setting-retry"
        onClick={onRetry}
        // Padded without taking height: the line has room for the text alone.
        className="-my-1 py-1 underline underline-offset-2"
      >
        {t('common.retry')}
      </button>
    </span>
  );
}

/** Under the setting, one line on a phone, whose screen the menu has to fit; held while the setting is off, so turning it on moves nothing. */
export function MenuQuotaNote({
  state,
  quota,
  onRetry,
}: {
  state: SwitchState;
  quota: SuggestionQuota;
  /** Reads the setting again after a failed read. */
  onRetry: () => void;
}) {
  const { t, locale } = useI18n();
  const stop: Stop | undefined =
    state === 'on' && quota.kind === 'spent'
      ? {
          testId: 'suggestions-spent',
          text: (
            <p className="pt-0.5 text-xs font-semibold">
              {t('suggestions.spent_short', {
                time: clockTime(quota.startsAgain, locale),
              })}
            </p>
          ),
        }
      : undefined;
  return (
    // As high as the framed message, so none of the lines moves the menu.
    <div className="min-h-6">
      <Note
        padding="py-0.5"
        line={
          <>
            {state === 'unreadable' && <UnreadSetting onRetry={onRetry} />}
            {state === 'on' && leftText(t, quota)}
          </>
        }
        stop={stop}
      />
    </div>
  );
}
