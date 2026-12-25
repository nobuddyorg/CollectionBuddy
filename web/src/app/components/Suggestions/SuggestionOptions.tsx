'use client';

import { useId, type ReactNode } from 'react';

import { useI18n } from '../../i18n/useI18n';
import Icon, { IconType } from '../Icon';

const BOX =
  'w-full overflow-hidden rounded-sm border border-control-border bg-card';
const HEADER = 'bg-muted px-3 py-1.5 text-sm';
// Muted text is too faint on the background a button gets under the mouse.
const QUIET = 'text-muted-foreground group-hover:text-foreground';

/** The sign in front of what a tap does, for the eye only. */
function Sign({ icon }: { icon: IconType }) {
  return (
    <Icon
      icon={icon}
      className="h-4 w-4 shrink-0 text-muted-foreground"
      aria-hidden="true"
    />
  );
}

export type Option = {
  testId: string;
  value: string;
  /** What is special about it. */
  mark?: string;
};

/** What a screen reader says for it: what a tap does, then the value. */
const spoken = ({ value, mark }: Option, action: string) =>
  [`${action}: ${value}`, mark].filter(Boolean).join(' ');

function OptionText({ option: { value, mark } }: { option: Option }) {
  return (
    <>
      {value}
      {mark && (
        <span data-testid="suggestion-mark" className={QUIET}>
          {' '}
          {mark}
        </span>
      )}
    </>
  );
}

/** A field that takes one value: what it has now, where it has something, over what it could have. */
export function ValueChoice({
  testId,
  heading,
  now,
  icon,
  action,
  options,
  onUse,
}: {
  testId: string;
  heading: string;
  /** What the field has; empty for nothing. */
  now: string;
  icon: IconType;
  /** What a tap does, read out before the value. */
  action: string;
  /** Best first. */
  options: Option[];
  onUse: (value: string) => void;
}) {
  const { t } = useI18n();
  const headingId = useId();
  const nowId = useId();
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      aria-describedby={now ? nowId : undefined}
      data-testid={testId}
      className={`${BOX} divide-y divide-control-border`}
    >
      <div className={HEADER}>
        <p id={headingId} className="font-medium">
          {heading}
        </p>
        {now && (
          <p
            id={nowId}
            data-testid="suggestion-now"
            className="line-clamp-2 break-words"
          >
            {t('suggestions.now')} {now}
          </p>
        )}
      </div>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          data-testid={option.testId}
          aria-label={spoken(option, action)}
          onClick={() => onUse(option.value)}
          className="group flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-muted transition-colors focus-visible:-outline-offset-2"
        >
          <Sign icon={icon} />
          <span className="min-w-0 break-words">
            <OptionText option={option} />
          </span>
        </button>
      ))}
    </div>
  );
}

export function AddChip({
  label,
  option,
  onUse,
}: {
  /** What the chip fills or adds to. */
  label: string;
  option: Option;
  onUse: () => void;
}) {
  const { t } = useI18n();
  return (
    <button
      type="button"
      data-testid={option.testId}
      aria-label={spoken(option, `${t('suggestions.add')}: ${label}`)}
      onClick={onUse}
      className="group flex min-h-11 max-w-full items-center gap-2 rounded-sm px-3 py-1.5 text-left text-sm ring-1 ring-inset ring-control-border hover:bg-muted transition-colors"
    >
      <Sign icon={IconType.Plus} />
      <span className="line-clamp-2 min-w-0 break-words">
        <span className={QUIET}>{label}:</span> <OptionText option={option} />
      </span>
    </button>
  );
}

/** What replaces nothing. */
export function AddGroup({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const headingId = useId();
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      data-testid="suggestions-add"
      className={BOX}
    >
      <p id={headingId} className={`${HEADER} font-medium`}>
        {t('suggestions.add')}
      </p>
      <div className="flex flex-wrap gap-2 p-2">{children}</div>
    </div>
  );
}
