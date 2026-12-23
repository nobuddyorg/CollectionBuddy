// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { focusMainContent } from './focusMainContent';

afterEach(() => document.body.replaceChildren());

describe('focusMainContent', () => {
  it('focuses the page’s main content, leaving the scroll position alone', () => {
    document.body.innerHTML = '<main id="main-content" tabindex="-1"></main>';
    const main = document.querySelector('main')!;
    const focus = vi.spyOn(main, 'focus');

    focusMainContent();

    expect(main).toHaveFocus();
    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  });

  it('does nothing on a page without one', () => {
    expect(focusMainContent).not.toThrow();
  });
});
