import type { PhotoUpload } from '../data/photoType';
import { drawAdjusted, type AdjustAnswer, type Adjusted } from './adjustJob';
import type { Adjustment } from './photoAdjustment';
import { onMainThread, pngOf } from './mainThreadCanvas';
import {
  askPhotoWorker,
  decodeUpright,
  workerCanDraw,
} from './photoWorkerClient';

async function adjustInWorker(
  file: Blob,
  adjustment: Adjustment,
): Promise<Adjusted> {
  const answer = await askPhotoWorker<AdjustAnswer>(
    { kind: 'adjust', file, adjustment },
    'The photo adjustment worker failed',
  );
  if ('error' in answer) throw new Error(answer.error);
  return answer;
}

async function adjustOnMainThread(
  file: Blob,
  adjustment: Adjustment,
): Promise<Adjusted> {
  const photo = await decodeUpright(file);
  const { canvas, transparent } = drawAdjusted(photo, {
    adjustment,
    contextOfSize: onMainThread,
  });
  const blob = await pngOf(canvas);
  return { blob, transparent };
}

/** The stored photo with `adjustment` baked in, ready for the upload to compress once: a cut-out stays see-through. */
export async function adjustPhoto(
  file: Blob,
  adjustment: Adjustment,
): Promise<PhotoUpload> {
  const { blob, transparent } = await (workerCanDraw()
    ? adjustInWorker(file, adjustment)
    : adjustOnMainThread(file, adjustment));
  return {
    file: new File([blob], 'adjusted.png', { type: 'image/png' }),
    encoding: transparent ? 'transparent' : 'opaque',
  };
}
