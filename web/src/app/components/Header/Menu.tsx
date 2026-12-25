'use client';

import Link from 'next/link';

import { useI18n } from '../../i18n/useI18n';
import { THEME_PREFERENCES, useTheme } from '../../useTheme';
import { PHOTO_BACKDROPS, usePhotoBackdrop } from '../../lib/usePhotoBackdrop';
import type { MenuProps } from './types';
import { CloseButton } from '../ui/CloseButton';
import { labelClasses } from '../ui/labelClasses';
import { WindowHeader, WINDOW_TITLE } from '../ui/WindowHeader';
import { BackgroundRemovalSetting } from '../BackgroundRemoval/BackgroundRemovalSetting';
import { LookupSetting } from '../Lookup/LookupSetting';
import { SuggestionSetting } from '../Suggestions/SuggestionSetting';
import { PasskeySetting } from './PasskeySetting';
import { PhotoStorage } from './PhotoStorage';

const MENU_ITEM =
  'w-full text-left px-3 min-h-11 flex items-center rounded-sm text-sm transition-colors';

function SegmentedControl<T extends string>({
  label,
  value,
  options,
  labels,
  onChange,
  testIdPrefix,
}: {
  label: string;
  value: T;
  options: readonly T[];
  labels: Record<T, string>;
  onChange: (value: T) => void;
  testIdPrefix: string;
}) {
  return (
    // Beside its caption on a phone, so the menu needs no scrolling; the caption goes above wherever both do not fit, and in the dropdown.
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-1.5 sm:block sm:space-y-1.5 sm:py-2">
      <span className="block w-30 text-sm sm:w-auto">{label}</span>
      {/* Equal segments: language names are never translated, so their width cannot be budgeted. */}
      <div
        role="group"
        aria-label={label}
        className="flex min-w-48 flex-1 rounded-lg border overflow-hidden"
      >
        {options.map((option) => (
          <button
            key={option}
            type="button"
            data-testid={`${testIdPrefix}-${option}`}
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={`flex-1 px-1 sm:px-2.5 min-h-9 text-xs transition-colors focus-visible:-outline-offset-2 focus-visible:outline-current ${
              value === option
                ? 'bg-primary text-primary-foreground'
                : 'hover:bg-muted'
            }`}
          >
            {labels[option]}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function Menu({
  user,
  open,
  onSignOut,
  onDeleteAccount,
  onClose,
  onDismiss,
  onOpenHelp,
}: MenuProps) {
  const { t, language, setLanguage } = useI18n();
  const { preference, setThemePreference } = useTheme();
  const { backdrop, setPhotoBackdrop } = usePhotoBackdrop();
  if (!open) return null;
  const menuId = 'user-menu';

  return (
    // The whole screen on a phone, where a dropdown leaves its controls too small; a dropdown from `sm` up.
    // A phone's rows share the height above the 38rem that everything switched on needs, so they are apart wherever they can be without scrolling.
    <div
      id={menuId}
      data-testid="user-menu"
      aria-labelledby="user-menu-button"
      className="fixed inset-0 z-modal flex flex-col gap-[clamp(0px,calc((100dvh-38rem)/12),0.875rem)] overflow-y-auto overscroll-contain bg-card text-card-foreground px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] sm:absolute sm:inset-auto sm:right-0 sm:mt-2 sm:block sm:w-[36rem] sm:max-w-[calc(100vw-2rem)] sm:max-h-[calc(100dvh-5.5rem)] sm:rounded-sm sm:border sm:p-1 sm:shadow-lg sm:backdrop-blur"
    >
      <WindowHeader
        className="sticky top-0 z-10 -mx-1 bg-card pt-[max(0.375rem,env(safe-area-inset-top))] sm:static sm:mx-0 sm:border-0 sm:py-2 sm:pr-3 sm:pl-3"
        title={
          <div className={`${WINDOW_TITLE} sm:hidden`}>
            {t('header.account_menu')}
          </div>
        }
        detail={<div className={labelClasses('truncate')}>{user.email}</div>}
      >
        <CloseButton
          testId="close-user-menu"
          label={t('header.close_menu')}
          onClick={onDismiss}
          className="sm:hidden"
        />
      </WindowHeader>

      <PhotoStorage />

      {/* Two columns where a dropdown has the width, so a laptop window shows it all without scrolling. */}
      <div className="contents sm:grid sm:grid-cols-2">
        <div className="contents sm:block">
          <SegmentedControl
            label={t('header.language')}
            value={language}
            options={['de', 'en']}
            labels={{
              de: t('header.language_de'),
              en: t('header.language_en'),
            }}
            onChange={setLanguage}
            testIdPrefix="lang"
          />
          <SegmentedControl
            label={t('header.theme')}
            value={preference}
            options={THEME_PREFERENCES}
            labels={{
              system: t('header.theme_system'),
              light: t('header.theme_light'),
              dark: t('header.theme_dark'),
            }}
            onChange={setThemePreference}
            testIdPrefix="theme"
          />
          <SegmentedControl
            label={t('header.photo_backdrop')}
            value={backdrop}
            options={PHOTO_BACKDROPS}
            labels={{
              theme: t('header.photo_backdrop_theme'),
              black: t('header.photo_backdrop_black'),
              white: t('header.photo_backdrop_white'),
            }}
            onChange={setPhotoBackdrop}
            testIdPrefix="photo-backdrop"
          />
        </div>
        <div className="contents sm:block">
          <BackgroundRemovalSetting />
          <LookupSetting />
          <SuggestionSetting />
          {/* Auth saves a passkey only for a confirmed email; the demo's anonymous user has none. */}
          {user.email && <PasskeySetting />}
        </div>
      </div>

      <div className="border-t sm:my-1" />

      <div className="grid grid-cols-2 sm:grid-cols-3">
        <button
          type="button"
          data-testid="open-help"
          onClick={onOpenHelp}
          aria-keyshortcuts="Control+/ Meta+/"
          className={`${MENU_ITEM} gap-3 hover:bg-muted`}
        >
          {t('header.help')}
          {/* Hidden from the name: aria-keyshortcuts already announces it. */}
          <kbd aria-hidden="true" className={labelClasses()}>
            {t('header.help_shortcut')}
          </kbd>
        </button>

        <Link
          href="/privacy"
          data-testid="menu-privacy-link"
          onClick={onClose}
          className={`${MENU_ITEM} hover:bg-muted`}
        >
          {t('privacy.link')}
        </Link>

        <button
          type="button"
          data-testid="sign-out"
          onClick={() => {
            void (async () => {
              await onSignOut();
              onClose();
            })();
          }}
          className={`${MENU_ITEM} hover:bg-muted`}
        >
          {t('header.sign_out')}
        </button>

        {/* Beside "sign out" on a phone; a row of its own in the dropdown. */}
        <div className="sm:col-span-3 sm:mt-1 sm:border-t sm:pt-1">
          <button
            type="button"
            data-testid="delete-account"
            onClick={onDeleteAccount}
            className={`${MENU_ITEM} hover:bg-destructive/10 text-destructive`}
          >
            {t('header.delete_account')}
          </button>
        </div>
      </div>
    </div>
  );
}
