// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { openedOn, type EditSession } from './editSession';
import { useEditMenu } from './useEditMenu';
import type { SessionState } from './useEditSession';

const image = { id: 'id-a', pathFull: 'a.webp' };
const stored = new Blob(['stored']);
const opened = (session: EditSession): SessionState => ({
  kind: 'open',
  image,
  session,
  saving: false,
});
const stepped = (key: number): EditSession => ({
  ...openedOn(stored),
  steps: [{ blob: stored, encoding: 'opaque', key }],
  made: key,
});

describe('useEditMenu', () => {
  it('is out from the start, while the photo is the one the session opened on', () => {
    const { result, rerender } = renderHook(
      (state: SessionState) => useEditMenu(state),
      { initialProps: { kind: 'closed' } },
    );
    expect(result.current.open).toBe(true);

    rerender(opened(openedOn(stored)));
    expect(result.current.open).toBe(true);
  });

  it('folds away once a step changes the photo, and stays so on a render with the same photo', () => {
    const { result, rerender } = renderHook(
      (state: SessionState) => useEditMenu(state),
      { initialProps: opened(openedOn(stored)) },
    );

    rerender(opened(stepped(1)));
    expect(result.current.open).toBe(false);
    rerender(opened(stepped(1)));
    expect(result.current.open).toBe(false);
  });

  it('comes back when asked, until the photo changes again', () => {
    const { result, rerender } = renderHook(
      (state: SessionState) => useEditMenu(state),
      { initialProps: opened(stepped(1)) },
    );
    rerender(opened(stepped(2)));
    expect(result.current.open).toBe(false);

    act(() => result.current.show());
    expect(result.current.open).toBe(true);
    rerender(opened(stepped(2)));
    expect(result.current.open).toBe(true);

    rerender(opened(openedOn(stored)));
    expect(result.current.open).toBe(false);
  });

  it('folds away when a session ends on a changed photo', () => {
    const { result, rerender } = renderHook(
      (state: SessionState) => useEditMenu(state),
      { initialProps: opened(stepped(3)) },
    );

    rerender({ kind: 'closed' });
    expect(result.current.open).toBe(false);
  });
});
