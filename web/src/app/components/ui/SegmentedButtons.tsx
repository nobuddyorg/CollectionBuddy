'use client';

import type { AriaAttributes } from 'react';

const HEIGHT = { sm: 'min-h-9', md: 'min-h-11' } as const;

/** One of a few choices, side by side in one frame. */
export function SegmentedButtons<T extends string>({
  value,
  options,
  labels,
  onChange,
  testIdPrefix,
  size,
  disabled = false,
  className = '',
  ...name
}: {
  value: T;
  options: readonly T[];
  labels: Record<T, string>;
  onChange: (value: T) => void;
  testIdPrefix: string;
  /** `md` stands as tall as a text field, `sm` as the account menu's rows. */
  size: keyof typeof HEIGHT;
  disabled?: boolean;
  className?: string;
} & Pick<AriaAttributes, 'aria-label' | 'aria-labelledby'>) {
  return (
    // Equal segments: language names are never translated, so their width cannot be budgeted.
    <div
      role="group"
      {...name}
      className={`flex overflow-hidden rounded-sm border border-control-border ${className}`.trim()}
    >
      {options.map((option) => (
        <button
          key={option}
          type="button"
          data-testid={`${testIdPrefix}-${option}`}
          aria-pressed={value === option}
          disabled={disabled}
          onClick={() => onChange(option)}
          className={`flex-1 px-1 sm:px-2.5 ${HEIGHT[size]} text-xs transition-colors focus-visible:-outline-offset-2 focus-visible:outline-current ${
            value === option
              ? 'bg-primary text-primary-foreground'
              : 'hover:bg-muted'
          }`}
        >
          {labels[option]}
        </button>
      ))}
    </div>
  );
}
