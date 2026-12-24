import { useEffect, type RefObject } from 'react';

import { scrollerOf } from '../../lib/scrollerOf';

const comesAfter = (element: Element, other: Element | null) =>
  other !== null &&
  // Exactly this bit: an element inside follows as well, and is also contained.
  element.compareDocumentPosition(other) === Node.DOCUMENT_POSITION_FOLLOWING;

/** Scrolls along when `above` changes height while a field below it has focus, so an answer does not push away what is being typed in; the browsers' own scroll anchoring stops at the top, and Safari has none. */
export function useSteadyField(above: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = above.current!;
    // The observer reports once on starting, so an element that appears late counts as grown by its whole height.
    let height = 0;
    const observer = new ResizeObserver(() => {
      const grown = element.offsetHeight - height;
      height = element.offsetHeight;
      if (!comesAfter(element, document.activeElement)) return;
      scrollerOf(element)?.scrollBy(0, grown);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [above]);
}
