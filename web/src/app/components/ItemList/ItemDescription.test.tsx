// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider';
import { ItemDescription } from './ItemDescription';

let report: () => void;
const disconnect = vi.fn();

const description = (text: string) => (
  <I18nProvider>
    <ItemDescription text={text} />
  </I18nProvider>
);

/** jsdom lays nothing out, so the heights of the whole text and of what shows are given. */
function layOut({ whole, shown }: { whole: number; shown: number }) {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(whole);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(shown);
  act(() => report());
}

const toggle = () => screen.queryByRole('button');

describe('ItemDescription', () => {
  beforeEach(() => {
    window.localStorage.setItem('lang', 'en');
    disconnect.mockClear();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          report = callback;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('offers nothing more where the text fits', () => {
    render(description('Short.'));
    layOut({ whole: 40, shown: 40 });
    expect(toggle()).not.toBeInTheDocument();
  });

  it('shows the whole of a cut text, and two lines of it again', async () => {
    render(description('A long story.'));
    layOut({ whole: 200, shown: 40 });
    const text = screen.getByText('A long story.');
    expect(text).toHaveClass('line-clamp-2');

    expect(toggle()).toHaveAccessibleName('Show more');
    expect(toggle()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(toggle()!);
    expect(text).not.toHaveClass('line-clamp-2');
    expect(disconnect).toHaveBeenCalled();

    expect(toggle()).toHaveAccessibleName('Show less');
    expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle()!);
    expect(text).toHaveClass('line-clamp-2');
  });

  it('takes the offer back once an edited text fits', () => {
    const { rerender } = render(description('A long story.'));
    layOut({ whole: 200, shown: 40 });
    rerender(description('Short.'));
    layOut({ whole: 40, shown: 40 });
    expect(toggle()).not.toBeInTheDocument();
  });
});
