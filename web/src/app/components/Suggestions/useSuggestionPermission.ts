'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  readSuggestionPermission,
  type PermissionQuestion,
  type SuggestionBlocker,
  type SuggestionPermission,
} from '../../data/suggestionOptIn';
import { useRequestSequence } from '../../lib/useRequestSequence';

/** `unknown` until Postgres answered: nothing is announced then, and nothing sent. */
export type PermissionState = SuggestionPermission | 'unknown';

export const isBlocked = (
  permission: PermissionState,
): permission is SuggestionBlocker =>
  permission !== 'allowed' && permission !== 'unknown';

async function readPermission(
  question: PermissionQuestion,
): Promise<PermissionState> {
  const { data, error } = await readSuggestionPermission(question);
  if (error !== null) {
    console.error('reading whether a photo may be sent failed', error);
    return 'unknown';
  }
  return data;
}

type Known = { permission: PermissionState; photoId: string | undefined };

// What concerns one stored photo alone; any other reason holds for the whole collection.
const PHOTO_BLOCKERS: PermissionState[] = ['adder_off', 'no_photo'];

const holdsFor = ({ permission, photoId }: Known, askedId?: string) =>
  photoId === askedId ||
  (isBlocked(permission) && !PHOTO_BLOCKERS.includes(permission));

/** Whether this photo may be sent from this collection; nothing is asked while the person's own switch is off. */
export function useSuggestionPermission(
  { categoryId, photoId }: PermissionQuestion,
  enabled: boolean,
) {
  const [known, setKnown] = useState<Known>({ permission: 'unknown', photoId });
  const { next, isCurrent } = useRequestSequence();

  /** Asks afresh, as the owner may have changed their mind; a failed answer leaves what was known. */
  const check = useCallback(() => {
    const stamp = next();
    return readPermission({ categoryId, photoId }).then((permission) => {
      if (permission !== 'unknown' && isCurrent(stamp)) {
        setKnown({ permission, photoId });
      }
      return permission;
    });
  }, [categoryId, photoId, next, isCurrent]);

  /** Takes the server's word, over an answer still on its way. */
  const markRefused = (blocker: SuggestionBlocker) => {
    next();
    setKnown({ permission: blocker, photoId });
  };

  useEffect(() => {
    if (enabled) void check();
  }, [enabled, check]);

  const permission = holdsFor(known, photoId) ? known.permission : 'unknown';
  return { permission, check, markRefused };
}

export type PermissionControl = ReturnType<typeof useSuggestionPermission>;
