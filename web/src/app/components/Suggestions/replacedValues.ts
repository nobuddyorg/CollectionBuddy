/** The fields that take one value, which a tap can replace. */
type Names = Record<'title' | 'place', string>;

/** One field: what the last tap put in, and the value it had before to offer back; each empty for none. */
type Replaced = { tapped: string; before: string };

export type ReplacedValues = Record<keyof Names, Replaced>;

const NONE: Replaced = { tapped: '', before: '' };

export const NOTHING_REPLACED: ReplacedValues = { title: NONE, place: NONE };

function afterTap(
  { tapped, before }: Replaced,
  { from, to }: { from: string; to: string },
): Replaced {
  if (to === from) return { tapped, before };
  const isReturn = to === before;
  const isOwn = from.trim() !== '' && from !== tapped;
  // One suggestion after another still leads back to what the person last wrote.
  const older = isReturn ? '' : before;
  return { tapped: isReturn ? '' : to, before: isOwn ? from : older };
}

/** What to offer back once a tap turned `form` into `filled`. */
export const withReplaced = (
  replaced: ReplacedValues,
  { form, filled }: { form: Names; filled: Names },
): ReplacedValues => ({
  title: afterTap(replaced.title, { from: form.title, to: filled.title }),
  place: afterTap(replaced.place, { from: form.place, to: filled.place }),
});
