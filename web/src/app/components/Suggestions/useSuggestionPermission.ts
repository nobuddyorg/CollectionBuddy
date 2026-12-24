'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  readSuggestionPermission,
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

async function readPermission(categoryId: string): Promise<PermissionState> {
  const { data, error } = await readSuggestionPermission(categoryId);
  if (error !== null) {
    console.error('reading whether a photo may be sent failed', error);
    return 'unknown';
  }
  return data;
}

/** Whether a photo may be sent from this collection; nothing is asked while the person's own switch is off. */
export function useSuggestionPermission(categoryId: string, enabled: boolean) {
  const [permission, setPermission] = useState<PermissionState>('unknown');
  const { next, isCurrent } = useRequestSequence();

  /** Asks afresh, as the owner may have changed their mind; a failed answer leaves what was known. */
  const check = useCallback(() => {
    const stamp = next();
    return readPermission(categoryId).then((answer) => {
      if (answer !== 'unknown' && isCurrent(stamp)) setPermission(answer);
      return answer;
    });
  }, [categoryId, next, isCurrent]);

  /** Takes the server's word, over an answer still on its way. */
  const markRefused = (blocker: SuggestionBlocker) => {
    next();
    setPermission(blocker);
  };

  useEffect(() => {
    if (enabled) void check();
  }, [enabled, check]);

  return { permission, check, markRefused };
}

export type PermissionControl = ReturnType<typeof useSuggestionPermission>;
