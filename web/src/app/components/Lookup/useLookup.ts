'use client';

import { useEffect, useRef, useState } from 'react';
import type { DownloadProgress } from '../../lib/fingerprint';
import { loadLookupRuntime } from './load';
import type { LookupAnswer } from './lookupRuntime';
import { markLookupModelReady } from './modelPreload';

export type LookupState =
  | { kind: 'choosing' }
  | { kind: 'working'; photo: File; download: DownloadProgress | 'none' }
  | { kind: 'answered'; photo: File; answer: LookupAnswer }
  | { kind: 'failed'; photo: File };

const CHOOSING: LookupState = { kind: 'choosing' };

/** One lookup at a time: a new photo, a reset or closing the dialog abandons the one under way. */
export function useLookup() {
  const [state, setState] = useState<LookupState>(CHOOSING);
  const running = useRef<AbortController>(new AbortController());

  const abandon = () => {
    running.current.abort();
    running.current = new AbortController();
    return running.current.signal;
  };

  useEffect(() => () => running.current.abort(), []);

  const lookUp = async (photo: File) => {
    const signal = abandon();
    setState({ kind: 'working', photo, download: 'none' });
    try {
      const runtime = await loadLookupRuntime();
      const answer = await runtime.lookUp(photo, {
        signal,
        onProgress: (download) => {
          if (!signal.aborted) {
            setState({ kind: 'working', photo, download });
          }
        },
      });
      if (signal.aborted) return;
      markLookupModelReady();
      setState({ kind: 'answered', photo, answer });
    } catch (error: unknown) {
      if (signal.aborted) return;
      console.error('The photo lookup failed', error);
      setState({ kind: 'failed', photo });
    }
  };

  const reset = () => {
    abandon();
    setState(CHOOSING);
  };

  return { state, lookUp, reset };
}
