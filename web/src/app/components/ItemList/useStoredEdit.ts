'use client';

import { useEffect, useRef, useState } from 'react';

import type { PhotoUpload } from '../../data/photoType';
import { useI18n } from '../../i18n/useI18n';
import type { CutoutProgress } from '../../lib/backgroundRemoval';
import { downloadPercent } from '../BackgroundRemoval/downloadPercent';
import { loadBackgroundRemoval } from '../BackgroundRemoval/load';
import { useToast } from '../Toast/ToastProvider';
import type { ImageEntry } from './types';

/** The two edits that find the item in a stored photo: crop to it, or take its background away. */
export type EditTool = 'crop' | 'cut-out';

/** How far an edit has come: downloading the model, then working on the item. */
export type EditStage =
  { kind: 'downloading'; percent: number } | { kind: 'working' };

/** An edit's result, losslessly as PNG, for the session's next step. */
export type Edited = { blob: Blob; transparent: boolean };

/** Nothing to save: no item was found, or (a crop) the photo is framed round it already. */
export type Unchanged = 'no-object' | 'already-framed';

export type StoredEdit =
  | { kind: 'closed' }
  | { kind: 'working'; tool: EditTool; image: ImageEntry; stage: EditStage }
  /** The result shows in the photo's place until Apply or Cancel. */
  | { kind: 'ready'; tool: EditTool; image: ImageEntry; edited: Edited }
  | { kind: 'unchanged'; tool: EditTool; image: ImageEntry; reason: Unchanged };

const CLOSED: StoredEdit = { kind: 'closed' };

/** The stage a worker's progress report puts the edit in. */
export function stageOf(progress: CutoutProgress): EditStage {
  return progress.stage === 'download'
    ? { kind: 'downloading', percent: downloadPercent(progress) }
    : { kind: 'working' };
}

/** The result as a step: a cut-out, or a crop of one, stays see-through. */
export function uploadOf({ blob, transparent }: Edited): PhotoUpload {
  return {
    file: new File([blob], 'edited.png', { type: 'image/png' }),
    encoding: transparent ? 'transparent' : 'opaque',
  };
}

type Module = Awaited<ReturnType<typeof loadBackgroundRemoval>>;
type JobOptions = Parameters<Module['cropToObject']>[1];

/** Runs `tool` on the session's photo in the photo worker: its result, or why there is nothing to save. */
async function runTool(
  tool: EditTool,
  { file, options }: { file: Blob; options: JobOptions },
): Promise<Edited | Unchanged> {
  const { cropToObject, removeBackground, NoObjectFoundError } =
    await loadBackgroundRemoval();
  try {
    if (tool === 'cut-out') {
      const cutout = await removeBackground(file, options);
      return { blob: cutout.blob, transparent: true };
    }
    const result = await cropToObject(file, options);
    return result.kind === 'cropped' ? result.crop : result.kind;
  } catch (error: unknown) {
    if (error instanceof NoObjectFoundError) return 'no-object';
    throw error;
  }
}

/** One crop or cut-out of the session's photo, from its button to Apply or Cancel: shown only, until `apply` hands it on. */
export function useStoredEdit(onApply: (photo: PhotoUpload) => void) {
  const { t } = useI18n();
  const toast = useToast();
  const [edit, setEdit] = useState<StoredEdit>(CLOSED);
  // Cancelling stops the worker, and so its ~200 MB of model, at once.
  const running = useRef(new AbortController());

  // Leaving the page while an edit works stops it too.
  useEffect(() => () => running.current.abort(), []);

  const fail = (message: string, error: unknown) => {
    setEdit(CLOSED);
    toast.reportError('edit photo', error, message);
  };

  const start = async (
    image: ImageEntry,
    { tool, source }: { tool: EditTool; source: Blob },
  ) => {
    running.current.abort();
    const controller = new AbortController();
    running.current = controller;
    const progress = (stage: EditStage) =>
      setEdit({ kind: 'working', tool, image, stage });
    progress({ kind: 'working' });
    try {
      const result = await runTool(tool, {
        file: source,
        options: {
          signal: controller.signal,
          onProgress: (report) => progress(stageOf(report)),
        },
      });
      setEdit(
        typeof result === 'string'
          ? { kind: 'unchanged', tool, image, reason: result }
          : { kind: 'ready', tool, image, edited: result },
      );
    } catch (error: unknown) {
      if (controller.signal.aborted) return;
      fail(
        tool === 'crop'
          ? t('item_list.crop_error')
          : t('item_list.cutout_error'),
        error,
      );
    }
  };

  const cancel = () => {
    running.current.abort();
    setEdit(CLOSED);
  };

  const apply = () => {
    if (edit.kind !== 'ready') return;
    onApply(uploadOf(edit.edited));
    setEdit(CLOSED);
  };

  return { edit, start, cancel, apply };
}

export type StoredEditApi = ReturnType<typeof useStoredEdit>;
