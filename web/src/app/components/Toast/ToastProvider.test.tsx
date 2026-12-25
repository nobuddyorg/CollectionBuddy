// @vitest-environment jsdom
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { leavingIsHeld } from '../../lib/useBeforeUnloadGuard.test-support';
import {
  appRoot,
  mountAppRoot,
  removeAppRoot,
} from '../CenteredModal/appRoot.test-support';
import CenteredModal from '../CenteredModal';
import { ToastWrapper } from '../providers.test-support';
import { useToast } from './ToastProvider';

// One button per message so a test fires one or several through userEvent, and so inside act().
function Trigger({ messages }: { messages: string[] }) {
  const toast = useToast();
  return (
    <>
      {messages.map((message) => (
        <button
          key={message}
          type="button"
          onClick={() => toast.announce(message)}
        >
          {message}
        </button>
      ))}
    </>
  );
}

function SuccessTrigger({ message }: { message: string }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.success(message)}>
      {message}
    </button>
  );
}

function ErrorTrigger({ message }: { message: string }) {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.error(message)}>
      {message}
    </button>
  );
}

function UndoableSuccessTrigger({
  message,
  onExpire,
  onUndo,
}: {
  message: string;
  onExpire: () => void | Promise<void>;
  onUndo: () => void;
}) {
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() => toast.success(message, { onUndo, onExpire })}
    >
      {message}
    </button>
  );
}

function ReportErrorTrigger({
  message,
  error,
}: {
  message: string;
  error: unknown;
}) {
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() => toast.reportError('trigger', error, message)}
    >
      {message}
    </button>
  );
}

function CommitTrigger({ onCommitted }: { onCommitted: () => void }) {
  const toast = useToast();
  return (
    <button
      type="button"
      onClick={() => void toast.commitPending().then(onCommitted)}
    >
      Commit
    </button>
  );
}

function renderWithToasts(ui: React.ReactNode) {
  return render(ui, { wrapper: ToastWrapper });
}

function renderUndoable(handlers: {
  onExpire: () => void | Promise<void>;
  onUndo?: () => void;
  onCommitted?: () => void;
}) {
  return renderWithToasts(
    <>
      <UndoableSuccessTrigger
        message="Entry deleted."
        onExpire={handlers.onExpire}
        onUndo={handlers.onUndo ?? vi.fn()}
      />
      <SuccessTrigger message="Entry added." />
      <CommitTrigger onCommitted={handlers.onCommitted ?? vi.fn()} />
    </>,
  );
}

function renderProvider(messages: string[]) {
  return renderWithToasts(<Trigger messages={messages} />);
}

const liveRegion = () => document.querySelector('[aria-live="polite"]');

describe('ToastProvider', () => {
  beforeEach(() => {
    // Pinned: I18nProvider otherwise falls back to jsdom's incidental navigator.language.
    window.localStorage.setItem('lang', 'en');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('throws when used outside a ToastProvider', () => {
    expect(() => renderHook(() => useToast())).toThrow(
      'useToast must be used within a ToastProvider',
    );
  });

  it('starts the polite live region empty', () => {
    renderProvider([]);
    expect(liveRegion()).toHaveTextContent('');
  });

  it('posts an announced outcome to the polite live region', async () => {
    renderProvider(['Entry added.']);

    await userEvent.click(screen.getByRole('button', { name: 'Entry added.' }));

    expect(liveRegion()).toHaveTextContent('Entry added.');
  });

  it('replaces the previous announcement rather than accumulating them', async () => {
    renderProvider(['Changes saved.', 'Entry deleted.']);

    await userEvent.click(
      screen.getByRole('button', { name: 'Changes saved.' }),
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Entry deleted.' }),
    );

    expect(liveRegion()).toHaveTextContent('Entry deleted.');
    expect(liveRegion()?.textContent).not.toContain('Changes saved');
  });

  it('keeps announcements separate from the assertive error toasts', async () => {
    renderProvider(['Entry added.']);

    await userEvent.click(screen.getByRole('button', { name: 'Entry added.' }));

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(
      document.querySelector('[aria-live="assertive"]'),
    ).not.toBeInTheDocument();
  });

  it('shows a success toast and speaks it through the polite live region, never as an assertive alert', async () => {
    renderWithToasts(<SuccessTrigger message="Category deleted." />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Category deleted.' }),
    );

    expect(screen.getByTestId('toast')).toHaveTextContent('Category deleted.');
    expect(liveRegion()).toHaveTextContent('Category deleted.');
    expect(screen.getByTestId('toast')).not.toHaveAttribute('aria-live');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('tells a screen reader how to undo, and marks the shortcut on the Undo button', async () => {
    renderUndoable({ onExpire: vi.fn() });

    await userEvent.click(
      screen.getByRole('button', { name: 'Entry deleted.' }),
    );

    expect(liveRegion()).toHaveTextContent('Entry deleted. Ctrl+Z undoes it.');
    expect(screen.getByRole('button', { name: 'Undo' })).toHaveAttribute(
      'aria-keyshortcuts',
      'Control+Z Meta+Z',
    );
  });

  // An inert ancestor silences a region; every dialog makes #app-root inert, a nested one keeps it so.
  it('speaks an outcome posted from inside a dialog, and from one raised over it', async () => {
    mountAppRoot();
    try {
      render(
        <CenteredModal open onOpenChange={vi.fn()} title="Edit entry">
          <Trigger messages={['Changes saved.']} />
          <CenteredModal open onOpenChange={vi.fn()} title="Confirm">
            <Trigger messages={['Photo deleted.']} />
          </CenteredModal>
        </CenteredModal>,
        { wrapper: ToastWrapper, container: appRoot() },
      );
      expect(appRoot().inert).toBe(true);

      for (const message of ['Changes saved.', 'Photo deleted.']) {
        await userEvent.click(screen.getByRole('button', { name: message }));

        expect(liveRegion()).toHaveTextContent(message);
        expect(appRoot()).not.toContainElement(liveRegion() as HTMLElement);
        expect(liveRegion()?.closest('[role="dialog"]')).toBeNull();
      }
    } finally {
      removeAppRoot();
    }
  });

  // Replacing the text inside one node is not reliably read out; inserting a new node is.
  it('announces the same message twice as a new node each time', async () => {
    renderProvider(['Entry added.']);
    const button = screen.getByRole('button', { name: 'Entry added.' });

    await userEvent.click(button);
    const first = liveRegion()?.firstElementChild;
    await userEvent.click(button);

    expect(liveRegion()).toHaveTextContent('Entry added.');
    expect(liveRegion()?.firstElementChild).not.toBe(first);
  });

  it('reportError posts an assertive alert and logs the scope and error', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const error = new Error('boom');
    renderWithToasts(
      <ReportErrorTrigger message="Could not save this entry." error={error} />,
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Could not save this entry.' }),
    );

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Could not save this entry.');
    expect(consoleError).toHaveBeenCalledWith('trigger', error);
    consoleError.mockRestore();
  });

  it('error() posts an assertive alert on its own, without going through reportError', async () => {
    renderWithToasts(<ErrorTrigger message="Could not load collections." />);

    await userEvent.click(
      screen.getByRole('button', { name: 'Could not load collections.' }),
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Could not load collections.',
    );
  });

  it('dismissing a toast from its own close button still commits onExpire, same as auto-dismiss', async () => {
    const onExpire = vi.fn();
    renderUndoable({ onExpire });

    await userEvent.click(
      screen.getByRole('button', { name: 'Entry deleted.' }),
    );
    const status = await screen.findByTestId('toast');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(status).not.toBeInTheDocument();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('auto-dismisses a toast on its own after the timeout, running onExpire', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onExpire = vi.fn();
    renderUndoable({ onExpire });

    fireEvent.click(screen.getByRole('button', { name: 'Entry deleted.' }));
    expect(screen.getByTestId('toast')).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });

    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('keeps an error until it is closed, however long that takes', () => {
    vi.useFakeTimers();
    renderWithToasts(<ErrorTrigger message="It broke" />);
    fireEvent.click(screen.getByRole('button', { name: 'It broke' }));

    act(() => void vi.advanceTimersByTime(60 * 60 * 1000));
    fireEvent.pointerLeave(screen.getByRole('alert'));
    act(() => void vi.advanceTimersByTime(60 * 60 * 1000));
    expect(screen.getByRole('alert')).toHaveTextContent('It broke');

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a repeated error once, as a new node, beside another one', () => {
    renderWithToasts(
      <>
        <ErrorTrigger message="It broke" />
        <ErrorTrigger message="So did this" />
        <SuccessTrigger message="Saved" />
      </>,
    );
    const press = (name: string) =>
      fireEvent.click(screen.getByRole('button', { name }));
    press('It broke');
    const first = screen.getByRole('alert');
    press('Saved');
    press('So did this');
    press('It broke');

    const alerts = screen.getAllByRole('alert');
    expect(alerts.map((alert) => alert.textContent)).toEqual([
      'So did this',
      'It broke',
    ]);
    expect(alerts).not.toContain(first);
    expect(screen.getAllByTestId('toast')).toHaveLength(3);
  });

  it('runs onUndo instead of onExpire when Undo is used', async () => {
    const onExpire = vi.fn();
    const onUndo = vi.fn();
    renderUndoable({ onExpire, onUndo });

    await userEvent.click(
      screen.getByRole('button', { name: 'Entry deleted.' }),
    );
    const status = await screen.findByTestId('toast');
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onExpire).not.toHaveBeenCalled();
    expect(status).not.toBeInTheDocument();
  });

  it('Undo cancels the commit for good: the window closing later runs nothing', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onExpire = vi.fn();
    const onUndo = vi.fn();
    renderUndoable({ onExpire, onUndo });

    fireEvent.click(screen.getByRole('button', { name: 'Entry deleted.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12000);
    });

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('Close commits once: the window closing later does not run it again', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const onExpire = vi.fn();
    renderUndoable({ onExpire });

    fireEvent.click(screen.getByRole('button', { name: 'Entry deleted.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(vi.getTimerCount()).toBe(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(12000);
    });

    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  it('commitPending after Close commits nothing a second time', async () => {
    const onExpire = vi.fn();
    const onCommitted = vi.fn();
    renderUndoable({ onExpire, onCommitted });

    await userEvent.click(
      screen.getByRole('button', { name: 'Entry deleted.' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await userEvent.click(screen.getByRole('button', { name: 'Commit' }));

    expect(onCommitted).toHaveBeenCalledTimes(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  // Sign-out calls this so a delete inside its undo window is sent while there is still a session.
  it('commitPending runs a pending onExpire once and resolves only after it has finished', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let finish = () => {};
    const onExpire = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const onCommitted = vi.fn();
    renderUndoable({ onExpire, onCommitted });

    fireEvent.click(screen.getByRole('button', { name: 'Entry deleted.' }));
    fireEvent.click(screen.getByRole('button', { name: 'Commit' }));

    expect(onExpire).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    expect(onCommitted).not.toHaveBeenCalled();

    await act(async () => {
      finish();
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(onCommitted).toHaveBeenCalledTimes(1);
    expect(onExpire).toHaveBeenCalledTimes(1);
  });

  // Cut short between the objects and the row, a delete loses the photos and leaves the entry.
  it('commitPending waits for a delete Close already started, and leaving is held until it is through', async () => {
    let finish = () => {};
    const onExpire = () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      });
    const onCommitted = vi.fn();
    renderUndoable({ onExpire, onCommitted });

    await userEvent.click(
      screen.getByRole('button', { name: 'Entry deleted.' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByTestId('toast')).not.toBeInTheDocument();
    expect(leavingIsHeld()).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Commit' }));
    expect(onCommitted).not.toHaveBeenCalled();

    await act(async () => finish());
    expect(onCommitted).toHaveBeenCalledTimes(1);
    expect(leavingIsHeld()).toBe(false);
  });

  it('logs a delete that fails unexpectedly and stops holding the tab for it', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    const failure = new Error('boom');
    renderUndoable({ onExpire: vi.fn().mockRejectedValue(failure) });

    await userEvent.click(
      screen.getByRole('button', { name: 'Entry deleted.' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(consoleError).toHaveBeenCalledWith('toast commit', failure);
    expect(leavingIsHeld()).toBe(false);
    consoleError.mockRestore();
  });

  it('commitPending leaves an undone delete alone', async () => {
    const onExpire = vi.fn();
    const onCommitted = vi.fn();
    renderUndoable({ onExpire, onCommitted });

    await userEvent.click(
      screen.getByRole('button', { name: 'Entry deleted.' }),
    );
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await userEvent.click(screen.getByRole('button', { name: 'Commit' }));

    expect(onCommitted).toHaveBeenCalledTimes(1);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it('asks before the tab goes only while a delete is waiting out its undo window', async () => {
    renderUndoable({ onExpire: vi.fn() });

    await userEvent.click(screen.getByRole('button', { name: 'Entry added.' }));
    expect(leavingIsHeld()).toBe(false);

    await userEvent.click(
      screen.getByRole('button', { name: 'Entry deleted.' }),
    );
    expect(leavingIsHeld()).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(leavingIsHeld()).toBe(false);
  });
});
