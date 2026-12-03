import { expect, type Page } from '@playwright/test';

/** Every shown button and link whose label runs past its padding, by test id or text. */
async function overflowingLabels(page: Page): Promise<string[]> {
  return page.locator('button:visible, a:visible').evaluateAll((elements) =>
    elements.flatMap((element) => {
      const text = element.textContent?.trim() ?? '';
      const box = element.getBoundingClientRect();
      // A skip link sits clipped to one pixel until it is focused.
      if (text === '' || box.width <= 1) return [];
      const style = getComputedStyle(element);
      const left =
        box.left +
        parseFloat(style.borderLeftWidth) +
        parseFloat(style.paddingLeft);
      const right =
        box.right -
        parseFloat(style.borderRightWidth) -
        parseFloat(style.paddingRight);
      const range = document.createRange();
      range.selectNodeContents(element);
      const label = range.getBoundingClientRect();
      // Half a pixel either way is rounding, not a label cut off.
      if (label.left >= left - 0.5 && label.right <= right + 0.5) return [];
      return [element.getAttribute('data-testid') ?? text];
    }),
  );
}

/** No label spills out of its button, the way a long German word did on a phone. */
export async function expectLabelsToFit(page: Page) {
  expect(await overflowingLabels(page)).toEqual([]);
}
