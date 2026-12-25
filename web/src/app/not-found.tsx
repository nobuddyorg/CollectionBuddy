'use client';

import Link from 'next/link';

import { buttonClasses } from './components/ui/buttonClasses';
import { useI18n } from './i18n/useI18n';

/** An address the app does not have, in the error screen's looks instead of Next's own English page. */
export default function NotFound() {
  const { t } = useI18n();
  return (
    <main
      data-testid="not-found"
      className="min-h-[100dvh] flex flex-col items-center justify-center gap-4 p-6 text-center bg-background text-foreground"
    >
      <h1 className="font-display text-lg">{t('app_error.not_found')}</h1>
      <Link
        href="/"
        data-testid="not-found-home"
        className={buttonClasses('inline-flex items-center')}
      >
        {t('privacy.back')}
      </Link>
    </main>
  );
}
