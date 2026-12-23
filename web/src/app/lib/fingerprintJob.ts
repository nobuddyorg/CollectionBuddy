import type { InferenceSession } from 'onnxruntime-web/wasm';

import { opaqueBounds, ownTransparency } from './cutoutImage';
import { drawScaled } from './downscale';
import { drawFitted } from './drawPhoto';
import {
  centreSquare,
  FINGERPRINT_INPUT,
  fingerprintOf,
  outlineSquare,
  type PhotoView,
  squareOnInput,
  toFingerprintInput,
} from './fingerprintTensor';
import { FINGERPRINT_MODEL_CACHE } from './modelCache';
import { loadModel } from './modelDownload';
import { offscreen } from './rotationJob';

export type FingerprintRequest =
  | { kind: 'fingerprint'; file: Blob; modelUrl: string; view: PhotoView }
  | { kind: 'preload-fingerprint'; modelUrl: string };

export type FingerprintReply =
  | { kind: 'progress'; loaded: number; total: number }
  | { kind: 'fingerprint'; fingerprint: Float32Array }
  | { kind: 'fingerprint-preloaded' }
  | { kind: 'failed'; message: string };

type Reply = (reply: FingerprintReply) => void;

// White, as stored cut-outs are shown on by default; the evaluation in design-decisions.md compared it.
const BACKDROP = '#ffffff';

// Kept for the worker's life, so a backfill opens the model once rather than once per photograph.
let session: { modelUrl: string; opened: Promise<InferenceSession> } | null =
  null;

async function openSession(modelUrl: string, reply: Reply) {
  const model = await loadModel(
    { url: modelUrl, cache: FINGERPRINT_MODEL_CACHE },
    (loaded, total) => reply({ kind: 'progress', loaded, total }),
  );
  const { InferenceSession } = await import('onnxruntime-web/wasm');
  return InferenceSession.create(model, { executionProviders: ['wasm'] });
}

function sessionFor(modelUrl: string, reply: Reply) {
  if (session?.modelUrl !== modelUrl) {
    const opened = openSession(modelUrl, reply);
    // A failed open is not kept, so the next request tries again.
    opened.catch(() => {
      if (session?.opened === opened) session = null;
    });
    session = { modelUrl, opened };
  }
  return session.opened;
}

/** The square around a cut-out's outline, or `null` for a photo with no see-through pixel. */
function cutoutSquare(file: Blob, bitmap: ImageBitmap) {
  // JPEG has no alpha channel, so there is nothing to read back.
  if (file.type === 'image/jpeg') return null;
  const copy = drawFitted(bitmap, {
    maxWidthOrHeight: FINGERPRINT_INPUT,
    type: file.type,
    contextOfSize: offscreen,
  });
  const { data } = copy
    .getContext('2d')!
    .getImageData(0, 0, copy.width, copy.height);
  const alpha = ownTransparency(data);
  if (alpha === null) return null;
  return outlineSquare({
    bounds: opaqueBounds(alpha, copy),
    copy,
    photo: bitmap,
  });
}

// Orientation from EXIF, so a portrait phone photo is seen upright; see-through pixels land on the backdrop.
async function modelPixels(
  file: Blob,
  { quarterTurns = 0, cropShare }: PhotoView,
): Promise<Uint8ClampedArray> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image',
  });
  try {
    const { box, to } = squareOnInput({
      square: cutoutSquare(file, bitmap) ?? centreSquare(bitmap, cropShare),
      photo: bitmap,
      input: FINGERPRINT_INPUT,
    });
    const canvas = new OffscreenCanvas(FINGERPRINT_INPUT, FINGERPRINT_INPUT);
    const context = canvas.getContext('2d')!;
    context.fillStyle = BACKDROP;
    context.fillRect(0, 0, FINGERPRINT_INPUT, FINGERPRINT_INPUT);
    const middle = FINGERPRINT_INPUT / 2;
    context.translate(middle, middle);
    context.rotate((quarterTurns * Math.PI) / 2);
    context.translate(-middle, -middle);
    drawScaled(context, {
      source: bitmap,
      box,
      to,
      contextOfSize: offscreen,
    });
    return context.getImageData(0, 0, FINGERPRINT_INPUT, FINGERPRINT_INPUT)
      .data;
  } finally {
    bitmap.close();
  }
}

async function fingerprint(
  {
    file,
    modelUrl,
    view,
  }: Extract<FingerprintRequest, { kind: 'fingerprint' }>,
  reply: Reply,
) {
  const [opened, pixels] = await Promise.all([
    sessionFor(modelUrl, reply),
    modelPixels(file, view),
  ]);
  const { Tensor } = await import('onnxruntime-web/wasm');
  const input = new Tensor('float32', toFingerprintInput(pixels), [
    1,
    3,
    FINGERPRINT_INPUT,
    FINGERPRINT_INPUT,
  ]);
  const outputs = await opened.run({ [opened.inputNames[0]]: input });
  const { data } = outputs[opened.outputNames[0]];
  if (!(data instanceof Float32Array)) {
    throw new Error('The fingerprint model returned no float32 output');
  }
  return fingerprintOf(data);
}

/** One request from the page, answered with download progress and then exactly one final reply. */
export async function handleFingerprintRequest(
  request: FingerprintRequest,
  reply: Reply,
): Promise<void> {
  try {
    if (request.kind === 'preload-fingerprint') {
      await sessionFor(request.modelUrl, reply);
      reply({ kind: 'fingerprint-preloaded' });
      return;
    }
    reply({
      kind: 'fingerprint',
      fingerprint: await fingerprint(request, reply),
    });
  } catch (error: unknown) {
    reply({ kind: 'failed', message: String(error) });
  }
}
