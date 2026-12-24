'use client';

import { useEffect, useRef, useState } from 'react';

import {
  askForSuggestion,
  type Suggestion,
  type SuggestionFailure,
  type SuggestionQuestion,
} from '../../data/suggestions';
import { suggestFromSimilar } from './suggestFromSimilar';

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

async function readPhoto(
  request: SuggestionRequest,
  signal: AbortSignal,
): Promise<SourceState> {
  try {
    return await askForSuggestion(request, signal);
  } catch (error: unknown) {
    if (!signal.aborted) console.error('Asking for a suggestion failed', error);
    return { kind: 'failed', failure: 'no_answer' };
  }
}

/** Asks each source that is on at once and shows each answer as it comes; asking again or leaving abandons what still runs. */
export function useSuggestions() {
  const [sources, setSources] = useState<SuggestionSources>(IDLE);
  const running = useRef<AbortController>(new AbortController());

  useEffect(() => () => running.current.abort(), []);

  const suggest = (request: SuggestionRequest) => {
    running.current.abort();
    running.current = new AbortController();
    const { signal } = running.current;
    const ask = (
      source: keyof SuggestionSources,
      answer: typeof readPhoto,
    ): SourceState => {
      if (!request.uses[source]) return { kind: 'idle' };
      void answer(request, signal).then((state) => {
        if (signal.aborted) return;
        setSources((current) => ({ ...current, [source]: state }));
      });
      return { kind: 'working' };
    };
    setSources({
      similar: ask('similar', compareSimilar),
      read: ask('read', readPhoto),
    });
  };

  return { sources, suggest };
}
