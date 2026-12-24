// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useKeptFocus } from './useKeptFocus';

/** A control of its own for each step, in a panel that keeps focus. */
function Steps({ step }: { step: string }) {
  const panel = useRef<HTMLDivElement>(null);
  useKeptFocus(step, panel);
  return (
    <>
      <div ref={panel} tabIndex={-1} data-testid="panel">
        <button key={step}>{step}</button>
      </div>
      <button>elsewhere</button>
    </>
  );
}

const button = (name: string) => screen.getByRole('button', { name });

describe('useKeptFocus', () => {
  it('takes focus when the step that held it is gone', () => {
    const { rerender } = render(<Steps step="choose" />);
    button('choose').focus();

    rerender(<Steps step="work" />);

    expect(screen.getByTestId('panel')).toHaveFocus();

    button('work').focus();
    rerender(<Steps step="choose" />);

    expect(screen.getByTestId('panel')).toHaveFocus();
  });

  // Scrolled there, a phone's form would jump away from the button just pressed.
  it('does not scroll to it', () => {
    const { rerender } = render(<Steps step="choose" />);
    button('choose').focus();
    const focus = vi.spyOn(screen.getByTestId('panel'), 'focus');

    rerender(<Steps step="work" />);

    expect(focus).toHaveBeenCalledExactlyOnceWith({ preventScroll: true });
  });

  it('leaves focus where the person has put it meanwhile', () => {
    const { rerender } = render(<Steps step="choose" />);
    button('elsewhere').focus();

    rerender(<Steps step="work" />);

    expect(button('elsewhere')).toHaveFocus();
  });

  it('takes none on opening, nor while the step stays', () => {
    const { rerender } = render(<Steps step="choose" />);
    expect(document.body).toHaveFocus();

    rerender(<Steps step="choose" />);

    expect(document.body).toHaveFocus();
  });
});
