'use client';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';

/** Previous, the position and Next, in one bar on every pointer type: hover-only edge buttons sat over the photograph on touch screens. */
export function PhotoPager({
  position,
  count,
  goTo,
}: {
  /** The shown photo's index. */
  position: number;
  count: number;
  /** Takes any index, past either end included. */
  goTo: (position: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div
      aria-live="polite"
      className="absolute bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-1/2 z-10 -translate-x-1/2 flex items-center gap-3"
    >
      <button
        data-testid="previous-image"
        onClick={() => goTo(position - 1)}
        className={PAGE_CLASSES}
        title={t('item_list.previous_image')}
        aria-label={t('item_list.previous_image')}
      >
        <Icon icon={IconType.ChevronLeft} className="w-5 h-5" />
      </button>

      <span
        data-testid="image-position"
        className="font-label text-xs text-muted-foreground"
      >
        {t('item_list.image_position', { current: position + 1, total: count })}
      </span>

      <button
        data-testid="next-image"
        onClick={() => goTo(position + 1)}
        className={PAGE_CLASSES}
        title={t('item_list.next_image')}
        aria-label={t('item_list.next_image')}
      >
        <Icon icon={IconType.ChevronRight} className="w-5 h-5" />
      </button>
    </div>
  );
}

const PAGE_CLASSES =
  'min-w-11 min-h-11 flex items-center justify-center rounded-sm text-foreground hover:bg-muted transition-colors';
