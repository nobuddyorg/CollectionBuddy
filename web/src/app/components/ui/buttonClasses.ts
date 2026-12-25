const LABELLED_BASE =
  'min-h-11 px-4 rounded-sm font-label text-xs disabled:opacity-40 aria-disabled:opacity-40';

const FRAME =
  'ring-1 ring-inset ring-control-border hover:bg-muted disabled:hover:bg-transparent transition-colors';

/** Buttons in a row that wraps: on a phone each fills its line, so stacked ones never form a staircase. */
export const WRAPPING_BUTTON_ROW =
  'flex flex-wrap justify-end gap-2 max-sm:*:not-only:flex-auto';

export const FILL_CLASSES = {
  primary: 'bg-primary text-primary-foreground hover:opacity-90',
  destructive: 'bg-destructive text-destructive-foreground hover:opacity-90',
} as const;

/** The rectangular sibling of `iconButtonClasses`, for a labelled control. */
export function buttonClasses(className = '') {
  return `${LABELLED_BASE} ${FRAME} ${className}`.trim();
}

/** The same frame around one icon, as high as the labelled buttons and fields beside it. */
export const FRAMED_ICON_BUTTON = `flex h-11 w-11 shrink-0 items-center justify-center rounded-sm text-foreground disabled:opacity-40 ${FRAME}`;

export function filledButtonClasses(
  variant: keyof typeof FILL_CLASSES,
  className = '',
) {
  return `${LABELLED_BASE} ${FILL_CLASSES[variant]} ${className}`.trim();
}
