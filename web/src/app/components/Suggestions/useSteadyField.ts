import { useEffect, type RefObject } from 'react';

function scrollerOf(element: Element): Element | null {
  let ancestor = element.parentElement;
  while (ancestor && getComputedStyle(ancestor).overflowY !== 'auto') {
    ancestor = ancestor.parentElement;
  }
  return ancestor;
}

const comesAfter = (element: Element, other: Element | null) =>
  other !== null &&
  // Exactly this bit: an element inside follows as well, and is also contained.
  element.compareDocumentPosition(other) === Node.DOCUMENT_POSITION_FOLLOWING;

/** Scrolls along when `above` changes height while a field below it has focus, so an answer does not push away what is being typed in; the browsers' own scroll anchoring stops at the top, and Safari has none. */
export function useSteadyField(above: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const element = above.current!;
    let height = element.offsetHeight;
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
