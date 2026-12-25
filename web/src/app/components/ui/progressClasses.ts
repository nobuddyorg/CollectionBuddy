/** Every progress bar: each engine's own bar and fill. Firefox fills an indeterminate bar whole, which would read as full; forced colours drop backgrounds, so they get a border and a system colour. */
export const PROGRESS_BAR =
  'block h-2 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary [&::-moz-progress-bar]:bg-primary forced-colors:border forced-colors:[&::-webkit-progress-value]:bg-[Highlight] forced-colors:[&::-moz-progress-bar]:bg-[Highlight] indeterminate:[&::-moz-progress-bar]:bg-transparent';
