'use client';

import { useCallback, useRef, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';
import { fieldClasses } from '../ui/fieldClasses';
import { labelClasses } from '../ui/labelClasses';
import { MAX_EMAIL_LENGTH } from '../../lib/textLimits';
import { endOfLocalDayIso, localDateStamp } from '../../lib/localDate';
import { FieldIconButton } from './Buttons';
import type { UseShares } from './useShares';

export function ShareInvite({ shares }: { shares: UseShares }) {
  const { t, locale } = useI18n();
  const { isSharing, createShare } = shares;
  const [email, setEmail] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const expiryInputRef = useRef<HTMLInputElement>(null);

  // typeof, not in: jsdom stubs showPicker as a non-function, and older Safari/Firefox lack it.
  const openDatePicker = useCallback(() => {
    const element = expiryInputRef.current!;
    if (typeof element.showPicker === 'function') {
      element.showPicker();
    } else {
      element.focus();
    }
  }, []);

  const onShare = useCallback(async () => {
    const trimmed = email.trim();
    if (!trimmed || isSharing) return;
    const expiresAt = expiryDate ? endOfLocalDayIso(expiryDate) : null;
    const ok = await createShare(trimmed, expiresAt);
    if (ok) {
      setEmail('');
      setExpiryDate('');
    }
  }, [email, expiryDate, isSharing, createShare]);

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor="share-email" className={labelClasses()}>
        {t('category_select.share_invite_label')}
      </label>
      {/* The date input is sr-only: engines render it too differently, so a button drives showPicker(). */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <input
          id="share-email"
          data-testid="share-email"
          type="email"
          value={email}
          maxLength={MAX_EMAIL_LENGTH}
          onChange={(event) => setEmail(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void onShare();
          }}
          placeholder={t('category_select.share_invite_placeholder')}
          className={fieldClasses('min-w-0 sm:flex-1')}
        />
        <div className="flex items-center gap-2">
          <div className="flex min-h-11 min-w-0 flex-1 items-center sm:w-56 sm:flex-none rounded-sm bg-card ring-1 ring-inset ring-control-border focus-within:ring-foreground">
            <button
              type="button"
              data-testid="share-expiry"
              onClick={openDatePicker}
              title={t('category_select.share_expiry_label')}
              className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-sm py-2 pl-3 pr-2 text-left hover:bg-muted transition-colors"
            >
              <Icon
                icon={IconType.Calendar}
                className="w-4 h-4 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <span
                className={`truncate ${expiryDate ? '' : 'text-muted-foreground'}`}
              >
                {expiryDate
                  ? t('category_select.share_expiry_chip', {
                      date: new Date(
                        `${expiryDate}T00:00:00`,
                      ).toLocaleDateString(locale),
                    })
                  : t('category_select.share_no_expiry')}
              </span>
            </button>
            {expiryDate && (
              <button
                type="button"
                data-testid="share-expiry-clear"
                onClick={() => setExpiryDate('')}
                aria-label={t('category_select.share_expiry_clear')}
                title={t('category_select.share_expiry_clear')}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:bg-muted transition-colors"
              >
                <Icon
                  icon={IconType.Close}
                  className="h-5 w-5"
                  aria-hidden="true"
                />
              </button>
            )}
          </div>
          <input
            ref={expiryInputRef}
            id="share-expiry"
            data-testid="share-expiry-input"
            type="date"
            value={expiryDate}
            // The picker offers local days, so the earliest is the local today, not UTC's.
            min={localDateStamp(new Date())}
            onChange={(event) => setExpiryDate(event.target.value)}
            aria-label={t('category_select.share_expiry_label')}
            className="sr-only"
            tabIndex={-1}
          />
          <FieldIconButton
            testId="share-submit"
            variant="primary"
            icon={IconType.Share}
            busy={isSharing}
            disabled={email.trim() === '' || isSharing}
            label={t('category_select.share_confirm')}
            onClick={() => void onShare()}
          />
        </div>
      </div>
    </div>
  );
}
