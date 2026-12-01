import type { PhotoEncoding, PhotoUpload } from '../../data/photoType';

/** One state of the photo in an edit session: its bytes, how they must be stored, and a key to show it by. */
export type SessionPhoto = { blob: Blob; encoding: PhotoEncoding; key: number };

/** Every edit made since Edit, in memory; nothing is stored until Save. */
export type EditSession = {
  /** As far back as Undo reaches: the stored photo, or the step the cap pushed off. */
  base: SessionPhoto;
  baseIsStored: boolean;
  steps: SessionPhoto[];
  /** Steps made so far, Undo or not: each new one takes the next key. */
  made: number;
};

/** At up to ~4 MB of pixels a step, Undo reaches this far back and no further. */
export const MAX_STEPS = 10;

/** A session on the stored photo's bytes. */
export function openedOn(stored: Blob): EditSession {
  return {
    base: { blob: stored, encoding: 'opaque', key: 0 },
    baseIsStored: true,
    steps: [],
    made: 0,
  };
}

/** The photo as the session has it now, which the next edit starts from. */
export function currentPhoto(session: EditSession): SessionPhoto {
  return session.steps.at(-1) ?? session.base;
}

/** Whether Save would store anything other than the photo already stored. */
export function hasChanges(session: EditSession): boolean {
  return session.steps.length > 0 || !session.baseIsStored;
}

export function canUndo(session: EditSession): boolean {
  return session.steps.length > 0;
}

/** A tool's result as the newest step; past the cap, the oldest step becomes the base. */
export function applied(
  session: EditSession,
  { file, encoding = 'opaque' }: PhotoUpload,
): EditSession {
  const made = session.made + 1;
  const steps = [...session.steps, { blob: file, encoding, key: made }];
  if (steps.length <= MAX_STEPS) return { ...session, steps, made };
  const [base, ...kept] = steps;
  return { base, baseIsStored: false, steps: kept, made };
}

/** The newest step taken back; with none, the session as it is. */
export function undone(session: EditSession): EditSession {
  return { ...session, steps: session.steps.slice(0, -1) };
}

/** What Save stores: the current photo, losslessly as PNG for the upload to compress once, see-through where a cut-out is. */
export function sessionUpload(session: EditSession): PhotoUpload {
  const { blob, encoding } = currentPhoto(session);
  return {
    file: new File([blob], 'edited.png', { type: 'image/png' }),
    encoding,
  };
}
