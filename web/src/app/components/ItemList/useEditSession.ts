'use client';

import { useRef, useState } from 'react';

import { downloadImageObject } from '../../data/images';
import type { PhotoUpload } from '../../data/photoType';
import { useI18n } from '../../i18n/useI18n';
import { useConfirm } from '../Confirm/ConfirmProvider';
import { useToast } from '../Toast/ToastProvider';
import {
  applied,
  hasChanges,
  openedOn,
  sessionUpload,
  undone,
  type EditSession,
} from './editSession';
import type { ImageEntry } from './types';

export type SessionState =
  | { kind: 'closed' }
  | { kind: 'reading'; image: ImageEntry }
  | { kind: 'open'; image: ImageEntry; session: EditSession; saving: boolean };

type Open = Extract<SessionState, { kind: 'open' }>;

const CLOSED: SessionState = { kind: 'closed' };

/** Whether ending the session now would throw edits away. */
export function isDirty(state: SessionState): state is Open {
  return state.kind === 'open' && hasChanges(state.session);
}

/** Whether Save has edits to store and is not storing them already. */
export function canSaveSession(state: SessionState): state is Open {
  return isDirty(state) && !state.saving;
}

/** One photo's edits, from Edit to Save or Cancel: the stored photo is read once, every tool works on the session's copy, and Save uploads once; `onSave` answers whether it was stored. */
export function useEditSession(
  onSave: (image: ImageEntry, photo: PhotoUpload) => Promise<boolean>,
) {
  const { t } = useI18n();
  const toast = useToast();
  const confirm = useConfirm();
  const [state, setState] = useState<SessionState>(CLOSED);
  // A photo read for a session since ended must not open a newer one.
  const opened = useRef(0);

  const changing = (change: (open: Open) => EditSession) =>
    setState((current) =>
      current.kind === 'open' && !current.saving
        ? { ...current, session: change(current) }
        : current,
    );

  const start = async (image: ImageEntry) => {
    opened.current += 1;
    const attempt = opened.current;
    setState({ kind: 'reading', image });
    // storage-js rejects, rather than answers with an error, when the photo's bytes stop halfway.
    const downloaded = await downloadImageObject(image.pathFull).catch(
      (error: unknown) => ({ data: null, error }),
    );
    if (attempt !== opened.current) return;
    if (downloaded.data === null) {
      setState(CLOSED);
      toast.reportError(
        'load photo for editing',
        downloaded.error,
        t('item_list.edit_load_error'),
      );
      return;
    }
    setState({
      kind: 'open',
      image,
      session: openedOn(downloaded.data),
      saving: false,
    });
  };

  const apply = (photo: PhotoUpload) =>
    changing(({ session }) => applied(session, photo));

  const undo = () => changing(({ session }) => undone(session));

  const end = () => {
    opened.current += 1;
    setState(CLOSED);
  };

  const keepEdits = () =>
    setState((current) =>
      current.kind === 'open' ? { ...current, saving: false } : current,
    );

  /** Ends the session, asking first where that would throw edits away; whether it ended. */
  const leave = async () => {
    // A session being saved has edits too, and leaves once the save is in.
    if (isDirty(state)) {
      if (state.saving) return false;
      if (!(await confirm(t('item_list.confirm_discard_edits')))) return false;
    }
    end();
    return true;
  };

  const save = async () => {
    if (!canSaveSession(state)) return;
    setState({ ...state, saving: true });
    let stored = false;
    try {
      stored = await onSave(state.image, sessionUpload(state.session));
    } finally {
      if (stored) end();
      else keepEdits();
    }
  };

  return { state, start, apply, undo, leave, save };
}

export type EditSessionApi = ReturnType<typeof useEditSession>;
