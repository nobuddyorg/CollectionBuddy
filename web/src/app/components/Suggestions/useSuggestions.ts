'use client';

import { useEffect, useRef, useState } from 'react';

import {
  askForSuggestion,
  type Suggestion,
  type SuggestionFailure,
  type SuggestionQuestion,
} from '../../data/suggestions';
import { suggestFromSimilar } from './suggestFromSimilar';
import { useSuggestionPreference } from './useSuggestionPreference';
import type { QuotaControl } from './useSuggestionQuota';

export type SourceFailure = SuggestionFailure | 'not_compared';

export type SourceState =
  | { kind: 'idle' }
  | { kind: 'working' }
  | { kind: 'answered'; suggestion: Suggestion }
  | { kind: 'failed'; failure: SourceFailure };

/** `similar` compares on this device, `read` sends the photo to the model. */
export type SuggestionSources = Record<'similar' | 'read', SourceState>;

const IDLE: SuggestionSources = {
  similar: { kind: 'idle' },
  read: { kind: 'idle' },
};

export type SuggestionRequest = SuggestionQuestion & {
  categoryId: string;
  /** Which sources the person has turned on. */
  uses: Record<keyof SuggestionSources, boolean>;
};

async function compareSimilar(
  { photo, categoryId }: SuggestionRequest,
  signal: AbortSignal,
): Promise<SourceState> {
  try {
    const suggestion = await suggestFromSimilar({ photo, categoryId }, signal);
    return { kind: 'answered', suggestion };
  } catch (error: unknown) {
    if (!signal.aborted) {
      console.error('Comparing with similar entries failed', error);
    }
    return { kind: 'failed', failure: 'not_compared' };
  }
}

/** Sends the photo only while something is left today, asked afresh: the last answer may be older than the day's last suggestion. */
async function readPhoto(
  request: SuggestionRequest,
  signal: AbortSignal,
  { refresh, markSpent }: QuotaControl,
): Promise<SourceState> {
  try {
    if ((await refresh()).kind === 'spent') return { kind: 'idle' };
    const askedAt = Date.now();
    const outcome = await askForSuggestion(request, signal);
    if (outcome.kind === 'spent') {
      markSpent(outcome.owner, askedAt);
      return { kind: 'idle' };
    }
    void refresh();
    return outcome;
  } catch (error: unknown) {
    if (!signal.aborted) console.error('Asking for a suggestion failed', error);
    return { kind: 'failed', failure: 'no_answer' };
  }
}

/** Asks each source that is on at once and shows each answer as it comes; asking again or leaving abandons what still runs, and turning suggestions off a photo not sent yet. */
export function useSuggestions(quota: QuotaControl) {
  const [sources, setSources] = useState<SuggestionSources>(IDLE);
  const { enabled: maySend } = useSuggestionPreference();
  const running = useRef({
    similar: new AbortController(),
    read: new AbortController(),
  });

  useEffect(() => () => running.current.similar.abort(), []);
  useEffect(() => () => running.current.read.abort(), [maySend]);

  const suggest = (request: SuggestionRequest) => {
    const ask = (
      source: keyof SuggestionSources,
      answer: (signal: AbortSignal) => Promise<SourceState>,
    ): SourceState => {
      running.current[source].abort();
      const controller = new AbortController();
      running.current[source] = controller;
      if (!request.uses[source]) return IDLE[source];
      void answer(controller.signal).then((state) => {
        if (running.current[source] !== controller) return;
        const outcome = controller.signal.aborted ? IDLE[source] : state;
        setSources((current) => ({ ...current, [source]: outcome }));
      });
      return { kind: 'working' };
    };
    setSources({
      similar: ask('similar', (signal) => compareSimilar(request, signal)),
      read: ask('read', (signal) => readPhoto(request, signal, quota)),
    });
  };

  return { sources, suggest };
}
