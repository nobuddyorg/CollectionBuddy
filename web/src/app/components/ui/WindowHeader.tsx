import type { ReactNode } from 'react';

// Wraps, down to a long address without a space: the title says what the window changes.
export const WINDOW_TITLE = 'font-display text-base wrap-anywhere';

/** The bar on top of every window: its title, what it is about, and the button that closes it. */
export function WindowHeader({
  title,
  detail,
  children,
  className = '',
}: {
  title: ReactNode;
  detail?: ReactNode;
  /** The close button. */
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`flex shrink-0 items-center gap-2 border-b py-1.5 pr-1.5 pl-4 ${className}`.trim()}
    >
      <div className="min-w-0 flex-1">
        {title}
        {detail}
      </div>
      {children}
    </div>
  );
}
