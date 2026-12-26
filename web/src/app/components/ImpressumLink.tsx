'use client';

import { useI18n } from '../i18n/useI18n';

// One for every nobuddy.org app, on the organisation's own site; its trailing-slash address is not served.
const IMPRESSUM_URL = 'https://nobuddy.org/about';

/** Who runs the app, as § 5 DDG asks for; a page outside the app. */
export function ImpressumLink({
  testId,
  className,
  onClick,
}: {
  testId: string;
  className: string;
  onClick?: () => void;
}) {
  const { t } = useI18n();
  return (
    <a
      href={IMPRESSUM_URL}
      data-testid={testId}
      onClick={onClick}
      className={className}
    >
      {t('impressum.link')}
    </a>
  );
}
