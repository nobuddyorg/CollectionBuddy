'use client';

import { useEffect, useSyncExternalStore } from 'react';

import {
  changeSwitch,
  loadSwitch,
  readSwitch,
  subscribeToSwitch,
  type SwitchState,
} from './suggestionSwitch';

const onServer = (): SwitchState => 'unknown';

/** Whether the account has suggestions from photos on, on every device; asked for whenever something first shows it, never at start-up. */
export function useSuggestionPreference() {
  const state = useSyncExternalStore(subscribeToSwitch, readSwitch, onServer);

  useEffect(() => {
    void loadSwitch();
  }, []);

  return {
    state,
    enabled: state === 'on',
    setEnabled: changeSwitch,
    retry: loadSwitch,
  };
}
