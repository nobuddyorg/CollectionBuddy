/** The nearest element around `element` that scrolls up and down, or `null` where only the page does. */
export function scrollerOf(element: Element): Element | null {
  let ancestor = element.parentElement;
  while (ancestor && getComputedStyle(ancestor).overflowY !== 'auto') {
    ancestor = ancestor.parentElement;
  }
  return ancestor;
}
