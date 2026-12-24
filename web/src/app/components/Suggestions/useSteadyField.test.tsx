// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { useSteadyField } from './useSteadyField';

let resized: () => void;
const observe = vi.fn();
const disconnect = vi.fn();
let height: number;

function Form() {
  const above = useRef<HTMLDivElement>(null);
  useSteadyField(above);
  return (
    <>
      <button>before</button>
      <div ref={above} data-testid="above">
        <button>inside</button>
      </div>
      <input aria-label="title" />
    </>
  );
}

function renderForm() {
  const rendered = render(
    <div data-testid="scroller" style={{ overflowY: 'auto' }}>
      <div>
        <Form />
      </div>
    </div>,
  );
  const scrollBy = vi.fn();
  screen.getByTestId('scroller').scrollBy = scrollBy;
  return { ...rendered, scrollBy };
}

const growTo = (to: number) =>
  act(() => {
    height = to;
    resized();
  });
const focus = (name: string) =>
  act(() =>
    (name === 'title'
      ? screen.getByLabelText(name)
      : screen.getByText(name)
    ).focus(),
  );

beforeEach(() => {
  height = 100;
  observe.mockReset();
  disconnect.mockReset();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = observe;
      disconnect = disconnect;
      constructor(callback: () => void) {
        resized = callback;
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(
    () => height,
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('useSteadyField', () => {
  it('scrolls along by what is added or taken away above the field in use', () => {
    const { scrollBy } = renderForm();
    expect(observe).toHaveBeenCalledExactlyOnceWith(
      screen.getByTestId('above'),
    );
    focus('title');

    growTo(349);
    expect(scrollBy).toHaveBeenLastCalledWith(0, 249);
    growTo(300);
    expect(scrollBy).toHaveBeenLastCalledWith(0, -49);
  });

  it.each(['before', 'inside'])(
    'leaves the scroll position alone while the focus is %s, and measures on from there',
    (name) => {
      const { scrollBy } = renderForm();
      focus(name);
      growTo(349);
      expect(scrollBy).not.toHaveBeenCalled();

      focus('title');
      growTo(350);
      expect(scrollBy).toHaveBeenCalledExactlyOnceWith(0, 1);
    },
  );

  it('does nothing while no control has the focus', () => {
    const { scrollBy } = renderForm();
    growTo(200);
    expect(scrollBy).not.toHaveBeenCalled();

    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(null);
    growTo(300);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it('works where nothing around it scrolls, and stops watching once it is gone', () => {
    const { unmount } = render(<Form />);
    focus('title');
    expect(() => growTo(200)).not.toThrow();

    unmount();
    expect(disconnect).toHaveBeenCalledOnce();
  });
});
