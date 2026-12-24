'use client';

import { useEffect, useRef, type RefObject } from 'react';

/** Focuses `container` when a change of `step` removed the control that had focus, which would otherwise fall back to the page. */
export function useKeptFocus(
  step: string,
  container: RefObject<HTMLElement | null>,
) {
  const previousStep = useRef(step);
  useEffect(() => {
    // The first step took no control away, and focus on opening is the dialog's to place.
    if (previousStep.current === step) return;
    previousStep.current = step;
    if (document.activeElement === document.body)
      container.current!.focus({ preventScroll: true });
  }, [step, container]);
}
