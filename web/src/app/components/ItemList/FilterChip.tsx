'use client';

import { focusMainContent } from '../../lib/focusMainContent';
import Icon, { IconType } from '../Icon';

/** Says the list is narrowed to one place or tag, so a short list never looks broken; × lifts it. */
export function FilterChip({
  testId,
  icon,
  label,
  clearLabel,
  name,
  onClear,
}: {
  /** Prefix of the chip's test ids: `<testId>`, `<testId>-name`, `<testId>-clear`. */
  testId: string;
  icon: IconType;
  /** The group's accessible name, such as "Place filter". */
  label: string;
  /** The × button's accessible name, such as "Show every place". */
  clearLabel: string;
  /** The place or tag the list is narrowed to. */
  name: string;
  onClear: () => void;
}) {
  return (
    <div
      role="group"
      data-testid={testId}
      aria-label={label}
      className="inline-flex max-w-full items-center gap-1.5 rounded-sm bg-muted pl-3 font-label text-xs"
    >
      <Icon icon={icon} className="h-4 w-4 shrink-0" aria-hidden />
      <span data-testid={`${testId}-name`} className="truncate">
        {name}
      </span>
      <button
        type="button"
        data-testid={`${testId}-clear`}
        onClick={() => {
          onClear();
          focusMainContent();
        }}
        title={clearLabel}
        aria-label={clearLabel}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-sm hover:bg-background/60"
      >
        <Icon icon={IconType.Close} className="h-5 w-5" />
      </button>
    </div>
  );
}
