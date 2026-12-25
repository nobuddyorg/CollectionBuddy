'use client';

import type { ButtonHTMLAttributes } from 'react';

import { FILL_CLASSES } from './buttonClasses';

const SIZE_CLASSES = {
  // As high as the account menu's rows.
  sm: 'w-9 h-9',
  md: 'w-9 h-9 max-sm:w-11 max-sm:h-11',
  lg: 'w-10 h-10',
  // Matches the min-h-11 form controls elsewhere.
  xl: 'w-11 h-11',
} as const;

// Always framed (hover-only never shows on phones); ring colour changes only under hover:hover.
const OUTLINE_BASE =
  'bg-card text-muted-foreground ring-1 ring-control-border/60 [@media(hover:hover)]:ring-transparent';

const VARIANT_CLASSES = {
  ...FILL_CLASSES,
  outline: `${OUTLINE_BASE} hover:bg-muted hover:text-foreground [@media(hover:hover)]:hover:ring-control-border`,
  outlineDestructive: `${OUTLINE_BASE} hover:bg-destructive/10 hover:text-destructive [@media(hover:hover)]:hover:ring-destructive/40`,
} as const;

export type IconButtonSize = keyof typeof SIZE_CLASSES;
export type IconButtonVariant = keyof typeof VARIANT_CLASSES;

/** Shared so non-button controls -- a file-input `<label>` -- can match. */
export function iconButtonClasses({
  variant = 'primary',
  size = 'md',
  className = '',
}: {
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  className?: string;
} = {}) {
  // :hover ignores the disabled attribute; only pointer-events-none stops a disabled button hovering.
  return `${SIZE_CLASSES[size]} flex items-center justify-center rounded-sm transition disabled:pointer-events-none disabled:opacity-40 ${VARIANT_CLASSES[variant]} ${className}`.trim();
}

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: IconButtonVariant;
  size?: IconButtonSize;
};

export function IconButton({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: IconButtonProps) {
  return (
    <button
      type={type}
      className={iconButtonClasses({ variant, size, className })}
      {...props}
    />
  );
}
