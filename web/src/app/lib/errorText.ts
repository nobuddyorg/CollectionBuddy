// The fields Supabase's PostgREST, Storage and Auth errors carry beside their message.
const DETAIL_FIELDS = [
  'code',
  'statusCode',
  'status',
  'details',
  'hint',
] as const;

function detailsOf(error: object): string[] {
  const record = error as Record<string, unknown>;
  return DETAIL_FIELDS.flatMap((field) => {
    const value = record[field];
    return typeof value === 'string' || typeof value === 'number'
      ? [`${field} ${value}`]
      : [];
  });
}

function headlineOf(error: object): string {
  const { name, message } = error as { name?: unknown; message?: unknown };
  const text = typeof message === 'string' ? message : JSON.stringify(error);
  return typeof name === 'string' && name !== '' ? `${name}: ${text}` : text;
}

/** One line that says what went wrong, its codes and its causes, for a person to read out where no console is. */
export function errorText(error: unknown): string {
  if (typeof error !== 'object' || error === null) return String(error);
  const details = detailsOf(error);
  const line =
    details.length > 0
      ? `${headlineOf(error)} (${details.join(', ')})`
      : headlineOf(error);
  const { cause } = error as { cause?: unknown };
  return cause === undefined ? line : `${line} ← ${errorText(cause)}`;
}
