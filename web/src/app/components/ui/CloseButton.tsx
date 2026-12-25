'use client';

import Icon, { IconType } from '../Icon';

/** The one button that closes a window, wherever it is; large enough not to be missed with a thumb. */
export function CloseButton({
  testId,
  label,
  onClick,
  className = '',
}: {
  testId: string;
  label: string;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-testid={testId}
      onClick={onClick}
      aria-label={label}
      title={label}
      className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-sm hover:bg-muted transition-colors ${className}`.trim()}
    >
      <Icon icon={IconType.Close} className="h-6 w-6" aria-hidden="true" />
    </button>
  );
}
