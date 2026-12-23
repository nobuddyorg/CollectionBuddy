// @vitest-environment jsdom
import { useRef } from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { useViewerFocus } from './useViewerFocus';

function Viewer({
  stage,
  open = true,
  toolPanel = false,
  edit = 'enabled',
}: {
  stage: string;
  open?: boolean;
  toolPanel?: boolean;
  edit?: 'enabled' | 'disabled' | 'missing';
}) {
  const viewerRef = useRef<HTMLDivElement>(null);
  const editToggleRef = useRef<HTMLButtonElement>(null);
  useViewerFocus({ stage, viewerRef, editToggleRef });
  if (!open) return null;
  return (
    <div ref={viewerRef} role="dialog" tabIndex={-1}>
      <button>Close</button>
      {edit !== 'missing' && (
        <button ref={editToggleRef} disabled={edit === 'disabled'}>
          Edit
        </button>
      )}
      {toolPanel && <div role="group" data-tool-panel tabIndex={-1} />}
    </div>
  );
}

const button = (name: string) => screen.getByRole('button', { name });

function renderViewer() {
  const { rerender } = render(<Viewer stage="photo" />);
  (document.activeElement as HTMLElement).blur();
  return rerender;
}

describe('useViewerFocus', () => {
  beforeEach(() => expect(document.body).toHaveFocus());

  it('gives lost focus to the panel of the tool that opened', () => {
    const rerender = renderViewer();
    rerender(<Viewer stage="tool" toolPanel />);
    expect(screen.getByRole('group')).toHaveFocus();
  });

  it('gives it to Edit where no tool is open', () => {
    const rerender = renderViewer();
    rerender(<Viewer stage="session" />);
    expect(button('Edit')).toHaveFocus();
  });

  it.each(['disabled', 'missing'] as const)(
    'gives it to the viewer itself where Edit is %s',
    (edit) => {
      const rerender = renderViewer();
      rerender(<Viewer stage="saving" edit={edit} />);
      expect(screen.getByRole('dialog')).toHaveFocus();
    },
  );

  it('moves it on from the viewer, where a tap leaves it', () => {
    const rerender = renderViewer();
    screen.getByRole('dialog').focus();
    rerender(<Viewer stage="tool" toolPanel />);
    expect(screen.getByRole('group')).toHaveFocus();
  });

  it('leaves focus on a control that has it', () => {
    const rerender = renderViewer();
    button('Close').focus();
    rerender(<Viewer stage="tool" toolPanel />);
    expect(button('Close')).toHaveFocus();
  });

  it('takes no focus while the viewer stays as it is', () => {
    const rerender = renderViewer();
    rerender(<Viewer stage="photo" toolPanel />);
    expect(document.body).toHaveFocus();
  });

  it('leaves focus alone once the viewer has closed', () => {
    const rerender = renderViewer();
    rerender(<Viewer stage="closed" open={false} />);
    expect(document.body).toHaveFocus();
  });
});
