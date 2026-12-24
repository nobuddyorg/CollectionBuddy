// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { scrollerOf } from './scrollerOf';

afterEach(() => {
  document.body.innerHTML = '';
});

describe('scrollerOf', () => {
  it('finds the nearest one around the element, not the element itself', () => {
    document.body.innerHTML = `
      <div style="overflow-y: auto">
        <div id="nearest" style="overflow-y: auto">
          <div style="overflow-y: hidden">
            <p style="overflow-y: auto"></p>
          </div>
        </div>
      </div>`;

    expect(scrollerOf(document.querySelector('p')!)).toBe(
      document.getElementById('nearest'),
    );
  });

  it('finds none where only the page scrolls', () => {
    document.body.innerHTML = '<div><p></p></div>';

    expect(scrollerOf(document.querySelector('p')!)).toBeNull();
  });
});
