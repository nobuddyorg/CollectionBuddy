'use client';

import { useId, useState } from 'react';

import { useI18n } from '../../i18n/useI18n';
import { usePasskeySupport } from '../../lib/usePasskeySupport';
import Icon, { IconType } from '../Icon';
import { iconButtonClasses } from '../ui/IconButton';
import { InfoToggle, MENU_ICON_BUTTON } from '../ui/InfoToggle';
import { StatusSpinner } from '../ui/Spinner';
import { usePasskeys } from './usePasskeys';

/** Passkey sign-in, confirmed by fingerprint, face or screen lock: saves one for this account and lists the saved ones, so a lost device can be removed. */
export function PasskeySetting() {
  const { t } = useI18n();
  const supported = usePasskeySupport();
  const { list, busy, add, remove } = usePasskeys();
  const hintId = useId();
  const [hintOpen, setHintOpen] = useState(false);
  const hasSaved = list.status === 'ready' && list.passkeys.length > 0;

  return (
    <div
      data-testid="passkey-setting"
      className="px-3 py-1 space-y-1.5 sm:py-2"
    >
      <div className="flex items-center gap-2">
        <span className="flex-1 text-sm">{t('passkeys.heading')}</span>
        {supported && (
          <button
            type="button"
            data-testid="passkey-add"
            disabled={busy}
            onClick={() => void add()}
            aria-label={t('passkeys.add')}
            title={t('passkeys.add')}
            className={MENU_ICON_BUTTON}
          >
            <Icon
              icon={IconType.Fingerprint}
              className="h-5 w-5"
              aria-hidden="true"
            />
          </button>
        )}
        <InfoToggle
          testId="passkey-info"
          label={t('passkeys.info_label')}
          hintId={hintId}
          open={hintOpen}
          onToggle={() => setHintOpen((open) => !open)}
        />
      </div>
      {!hasSaved && (
        <p
          data-testid="passkey-confirm-with"
          className="text-xs text-muted-foreground"
        >
          {t('passkeys.confirm_with')}
        </p>
      )}
      <p
        id={hintId}
        hidden={!hintOpen}
        data-testid="passkey-hint"
        className="text-xs text-muted-foreground"
      >
        {t('passkeys.hint')}
      </p>

      {list.status === 'loading' && (
        <StatusSpinner size="sm" label={t('common.loading')} />
      )}
      {list.status === 'failed' && (
        <p role="alert" className="text-xs text-destructive">
          {t('passkeys.list_error')}
        </p>
      )}
      {hasSaved && (
        <ul data-testid="passkey-list" className="space-y-1">
          {list.passkeys.map((passkey) => {
            const name = passkey.friendly_name || t('passkeys.unnamed');
            return (
              <li
                key={passkey.id}
                data-testid="passkey"
                className="flex items-center gap-2 text-xs"
              >
                <span className="flex-1 truncate">{name}</span>
                <button
                  type="button"
                  data-testid="passkey-remove"
                  disabled={busy}
                  onClick={() => void remove(passkey.id)}
                  aria-label={t('passkeys.remove', { name })}
                  className={iconButtonClasses({
                    variant: 'outlineDestructive',
                    size: 'sm',
                  })}
                >
                  <Icon
                    icon={IconType.Trash}
                    className="w-4 h-4"
                    aria-hidden="true"
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
