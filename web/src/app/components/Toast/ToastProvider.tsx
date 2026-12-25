'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { useI18n } from '../../i18n/useI18n';
import { useBeforeUnloadGuard } from '../../lib/useBeforeUnloadGuard';
import { Portal } from '../CenteredModal/Portal';
import Icon, { IconType } from '../Icon';
import {
  type Countdown,
  type HoldReason,
  holdCountdown,
  releaseCountdown,
  startCountdown,
} from './countdown';
import { createPendingToasts } from './pendingToasts';
import { isUndoShortcut } from './undoShortcut';

type ToastKind = 'error' | 'success';
type ToastEntry = {
  id: number;
  message: string;
  kind: ToastKind;
  onUndo?: () => void;
  onExpire?: () => void | Promise<void>;
};
type PendingToast = {
  entry: ToastEntry;
  countdown: Countdown;
  /** Set only while the countdown runs. */
  timer?: ReturnType<typeof setTimeout>;
};
type SuccessOptions = {
  /** Cancels onExpire and runs instead: the toast's Undo button, also on Ctrl+Z. */
  onUndo?: () => void;
  /** Runs once, on auto-dismiss or the close button; the deferred destructive step goes here. */
  onExpire?: () => void | Promise<void>;
};

type ToastApi = {
  /** Stays until it is closed: what went wrong must not disappear unread. */
  error: (message: string) => void;
  /** Visible, self-dismissing confirmation for actions whose only other signal is structural. */
  success: (message: string, options?: SuccessOptions) => void;
  /** Posts an outcome to the app-level polite live region. */
  announce: (message: string) => void;
  /** console.error(scope, error) plus toast.error(message). */
  reportError: (scope: string, error: unknown, message: string) => void;
  /** Expires every success toast now, and resolves once every onExpire has finished, one already running included. */
  commitPending: () => Promise<void>;
};

const ToastContext = createContext<ToastApi | undefined>(undefined);

export function useToast(): ToastApi {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}

const AUTO_DISMISS_MS = 6000;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const [toasts, setToasts] = useState<ToastEntry[]>([]);
  // Keyed, so the same message twice still inserts a node the live region announces.
  const [announcement, setAnnouncement] = useState({ key: 0, message: '' });
  const nextId = useRef(0);

  const [mounted, setMounted] = useState(false);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- a post-mount flag keeps the client's first render identical to the server's (no portal) for hydration
  useEffect(() => setMounted(true), []);

  // Kept by id so expire() reads onExpire outside a setState updater, which Strict Mode runs twice.
  const [pending] = useState(() => createPendingToasts<PendingToast>());

  // Commits under way: their toasts are gone, but leaving or signing out would still cut them short.
  const committing = useRef(new Set<Promise<void>>());
  const [committingCount, setCommittingCount] = useState(0);

  // Every way out of a toast goes through here; take() makes it the toast's only one.
  const settle = useCallback(
    (id: number) => {
      const taken = pending.take(id);
      setToasts((previous) => previous.filter((entry) => entry.id !== id));
      clearTimeout(taken?.timer);
      return taken?.entry;
    },
    [pending],
  );

  // Auto-dismiss and the close button both commit; only Undo skips onExpire.
  const expire = useCallback(
    (id: number) => {
      const onExpire = settle(id)?.onExpire;
      if (!onExpire) return;
      const commit = (async () => onExpire())();
      const running = committing.current;
      running.add(commit);
      setCommittingCount(running.size);
      void commit
        .catch((error: unknown) => console.error('toast commit', error))
        .finally(() => {
          running.delete(commit);
          setCommittingCount(running.size);
        });
    },
    [settle],
  );

  const undo = useCallback(
    (id: number) => {
      settle(id)?.onUndo?.();
    },
    [settle],
  );

  const schedule = useCallback(
    (id: number, countdown: Countdown) =>
      countdown.kind === 'running'
        ? setTimeout(() => expire(id), countdown.remainingMs)
        : undefined,
    [expire],
  );

  const adjust = useCallback(
    (id: number, change: (countdown: Countdown, now: number) => Countdown) => {
      pending.update(id, (held) => {
        const countdown = change(held.countdown, Date.now());
        if (countdown === held.countdown) return held;
        clearTimeout(held.timer);
        return { ...held, countdown, timer: schedule(id, countdown) };
      });
    },
    [pending, schedule],
  );

  // WCAG 2.2.1: a success toast's time runs only while it is neither pointed at nor focused.
  const hold = useCallback(
    (id: number, reason: HoldReason) =>
      adjust(id, (countdown, now) => holdCountdown(countdown, { reason, now })),
    [adjust],
  );
  const release = useCallback(
    (id: number, reason: HoldReason) =>
      adjust(id, (countdown, now) =>
        releaseCountdown(countdown, { reason, now }),
      ),
    [adjust],
  );

  const commitPending = useCallback(async () => {
    pending.ids().forEach(expire);
    await Promise.all(committing.current);
  }, [pending, expire]);

  // A deferred delete lives only in this tab: leaving would drop it unsent, or half done once it has started.
  useBeforeUnloadGuard(
    committingCount > 0 || toasts.some((entry) => entry.onExpire),
  );

  const postSuccess = useCallback(
    (message: string, options?: SuccessOptions) => {
      const id = ++nextId.current;
      const entry: ToastEntry = {
        id,
        message,
        kind: 'success',
        onUndo: options?.onUndo,
        onExpire: options?.onExpire,
      };
      const countdown = startCountdown(AUTO_DISMISS_MS, Date.now());
      pending.add(id, { entry, countdown, timer: schedule(id, countdown) });
      setToasts((previous) => [...previous, entry]);
    },
    [pending, schedule],
  );

  // The toasts sit last in the tab order; the shortcut reaches Undo from wherever focus is.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const newest = toasts.findLast((entry) => entry.onUndo);
      if (!newest || !isUndoShortcut(event)) return;
      event.preventDefault();
      undo(newest.id);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [toasts, undo]);

  const announce = useCallback((message: string) => {
    setAnnouncement((previous) => ({ key: previous.key + 1, message }));
  }, []);

  // A new node each time, so a repeat is spoken again; in place of the old one, so a retry piles nothing up.
  const error = useCallback((message: string) => {
    const id = ++nextId.current;
    setToasts((previous) => [
      ...previous.filter(
        (entry) => entry.kind !== 'error' || entry.message !== message,
      ),
      { id, message, kind: 'error' },
    ]);
  }, []);
  // Spoken through the persistent live region: one inserted already filled is not reliably read.
  const success = useCallback(
    (message: string, options?: SuccessOptions) => {
      postSuccess(message, options);
      announce(
        options?.onUndo
          ? `${message} ${t('common.undo_shortcut_hint')}`
          : message,
      );
    },
    [postSuccess, announce, t],
  );

  const reportError = useCallback(
    (scope: string, cause: unknown, message: string) => {
      console.error(scope, cause);
      error(message);
    },
    [error],
  );

  const api = useMemo<ToastApi>(
    () => ({ error, success, announce, reportError, commitPending }),
    [error, success, announce, reportError, commitPending],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {mounted && (
        <Portal>
          {/* The app's one polite live region, in the portal because an open dialog makes everything under #app-root inert */}
          <span className="sr-only" aria-live="polite">
            <span key={announcement.key}>{announcement.message}</span>
          </span>
          <div className="fixed inset-x-0 bottom-4 z-overlay flex flex-col items-center gap-2 px-4 pointer-events-none">
            {toasts.map((entry) => (
              // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- hover and focus only hold the timer; the buttons inside carry every interaction
              <div
                key={entry.id}
                data-testid="toast"
                role={entry.kind === 'error' ? 'alert' : undefined}
                aria-live={entry.kind === 'error' ? 'assertive' : undefined}
                onPointerEnter={() => hold(entry.id, 'hover')}
                onPointerLeave={() => release(entry.id, 'hover')}
                onFocus={() => hold(entry.id, 'focus')}
                onBlur={() => release(entry.id, 'focus')}
                className={`pointer-events-auto max-w-sm w-full rounded-sm shadow-lg px-4 py-3 flex items-start gap-3 ${
                  entry.kind === 'error'
                    ? 'bg-destructive text-destructive-foreground'
                    : 'bg-primary text-primary-foreground'
                }`}
              >
                <span className="flex-1 text-sm">{entry.message}</span>
                {entry.onUndo && (
                  <>
                    <button
                      type="button"
                      data-testid="toast-action"
                      onClick={() => undo(entry.id)}
                      aria-keyshortcuts="Control+Z Meta+Z"
                      // As tall as the message box, whose padding it reaches into, so the box stays as it is.
                      className="shrink-0 -my-3 min-h-11 px-1 text-sm font-medium underline underline-offset-2 focus-visible:outline-current"
                    >
                      {t('common.undo')}
                    </button>
                    <kbd
                      aria-hidden="true"
                      className="hidden pointer-fine:inline shrink-0 font-sans text-xs leading-5"
                    >
                      {t('common.undo_shortcut')}
                    </kbd>
                  </>
                )}
                <button
                  type="button"
                  data-testid="toast-close"
                  onClick={() => expire(entry.id)}
                  className="-my-3 -mr-3 -ml-2 flex h-11 w-11 shrink-0 items-center justify-center focus-visible:-outline-offset-4 focus-visible:outline-current"
                  aria-label={t('common.close')}
                >
                  <Icon icon={IconType.Close} className="w-6 h-6" />
                </button>
              </div>
            ))}
          </div>
        </Portal>
      )}
    </ToastContext.Provider>
  );
}
