'use client';

import { useEffect, useRef, useState } from 'react';

import {
  askForSuggestion,
  type Suggestion,
  type SuggestionFailure,
  type SuggestionQuestion,
} from '../../data/suggestions';
import type { ModelDownload } from '../Lookup/ModelDownload';
import { suggestFromSimilar } from './suggestFromSimilar';
import { isBlocked, type PermissionControl } from './useSuggestionPermission';
import type { QuotaControl } from './useSuggestionQuota';

export type SourceFailure =
  SuggestionFailure | 'not_compared' | 'photo_not_loaded';

export type SourceState =
  | { kind: 'idle' }
  | { kind: 'working'; download: ModelDownload }
  | { kind: 'answered'; suggestion: Suggestion }
  | { kind: 'failed'; failure: SourceFailure };

/** `similar` compares on this device, `read` sends the photo to the model. */
export type SuggestionSources = Record<'similar' | 'read', SourceState>;

const NOT_LOADED: SourceState = {
  kind: 'failed',
  failure: 'photo_not_loaded',
};

const IDLE: SuggestionSources = {
  similar: { kind: 'idle' },
  read: { kind: 'idle' },
};

export type SuggestionRequest = Omit<SuggestionQuestion, 'photo'> & {
  /** Called once per request, so a stored photo is fetched only when it is asked about. */
  loadPhoto: () => Promise<File>;
  /** The entry the photo belongs to; unset for a new one. */
  entryId?: string;
  /** Which sources the person has turned on. */
  uses: Record<keyof SuggestionSources, boolean>;
};

/** The request with its photo loaded. */
type LoadedRequest = SuggestionRequest & { photo: File };

async function compareSimilar(
  { photo, categoryId, entryId }: LoadedRequest,
  signal: AbortSignal,
  onProgress: (download: ModelDownload) => void,
): Promise<SourceState> {
  try {
    const suggestion = await suggestFromSimilar(
      { photo, categoryId, entryId },
      { signal, onProgress },
    );
    return { kind: 'answered', suggestion };
  } catch (error: unknown) {
    if (!signal.aborted) {
      console.error('Comparing with similar entries failed', error);
    }
    return { kind: 'failed', failure: 'not_compared' };
  }
}

/** What has to agree before a photo is sent. */
export type Checks = { quota: QuotaControl; permission: PermissionControl };

/** Sends the photo only while it may be and something is left today, both asked afresh: the last answers may be older than an owner's change of mind or the day's last suggestion. */
async function readPhoto(
  request: LoadedRequest,
  signal: AbortSignal,
  { quota: { refresh, markSpent }, permission: { check, markRefused } }: Checks,
): Promise<SourceState> {
  try {
    const [permission, left] = await Promise.all([check(), refresh()]);
    if (left.kind === 'spent' || isBlocked(permission)) {
      return { kind: 'idle' };
    }
    if (permission === 'unknown') {
      return { kind: 'failed', failure: 'no_answer' };
    }
    const askedAt = Date.now();
    const outcome = await askForSuggestion(request, signal);
    if (outcome.kind === 'spent') {
      markSpent(outcome.owner, askedAt);
      return { kind: 'idle' };
    }
    if (outcome.kind === 'blocked') {
      markRefused(outcome.blocker);
      return { kind: 'idle' };
    }
    void refresh();
    return outcome;
  } catch (error: unknown) {
    if (!signal.aborted) console.error('Asking for a suggestion failed', error);
    return { kind: 'failed', failure: 'no_answer' };
  }
}

/** Lost access keeps the photo back too, and the permission's own message says so. */
async function withoutPhoto(
  { uses }: SuggestionRequest,
  { permission: { permission, check } }: Checks,
): Promise<SourceState> {
  const answer = uses.read ? await check() : permission;
  return answer === 'no_access' ? { kind: 'idle' } : NOT_LOADED;
}

/** Asks each source that is on at once and shows each answer as it comes; asking again or leaving abandons what still runs. */
export function useSuggestions(checks: Checks) {
  const [sources, setSources] = useState<SuggestionSources>(IDLE);
  const running = useRef({
    similar: new AbortController(),
    read: new AbortController(),
  });

  useEffect(
    () => () => {
      running.current.similar.abort();
      running.current.read.abort();
    },
    [],
  );

  const suggest = (request: SuggestionRequest) => {
    const loading = request.loadPhoto().then(
      (photo) => ({ photo }),
      (error: unknown) => {
        console.error('The photo to suggest from could not be loaded', error);
        return withoutPhoto(request, checks);
      },
    );
    const ask = (
      source: keyof SuggestionSources,
      answer: (
        loaded: LoadedRequest,
        signal: AbortSignal,
      ) => Promise<SourceState>,
    ): SourceState => {
      running.current[source].abort();
      const controller = new AbortController();
      running.current[source] = controller;
      if (!request.uses[source]) return IDLE[source];
      const answered = loading.then((loaded) => {
        if ('kind' in loaded) return loaded;
        if (controller.signal.aborted) return IDLE[source];
        return answer({ ...request, ...loaded }, controller.signal);
      });
      void answered.then((state) => {
        if (running.current[source] !== controller) return;
        const outcome = controller.signal.aborted ? IDLE[source] : state;
        setSources((current) => ({ ...current, [source]: outcome }));
      });
      return { kind: 'working', download: 'none' };
    };
    setSources({
      similar: ask('similar', (loaded, signal) =>
        compareSimilar(loaded, signal, (download) => {
          if (signal.aborted) return;
          const similar: SourceState = { kind: 'working', download };
          setSources((current) => ({ ...current, similar }));
        }),
      ),
      read: ask('read', (loaded, signal) => readPhoto(loaded, signal, checks)),
    });
  };

  return { sources, suggest };
}
