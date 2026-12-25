'use client';

import Icon, { IconType } from '../Icon';

/** A bare icon in a row of the account menu, as high as the row. */
export const MENU_ICON_BUTTON =
  'flex h-9 w-9 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted transition-colors disabled:opacity-40';

/** The "i" at the end of a setting's row, which shows its hint. */
export function InfoToggle({
  testId,
  label,
  hintId,
  open,
  onToggle,
}: {
  testId: string;
  label: string;
  hintId: string;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={label}
      aria-expanded={open}
      aria-controls={hintId}
      onClick={onToggle}
      // Pulled out by its own padding, so the icon, not the box around it, ends at the menu's edge.
      className={`${MENU_ICON_BUTTON} -mr-2.5`}
    >
      <Icon icon={IconType.Info} className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}
