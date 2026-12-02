import { MODEL_SIZE } from './isnetTensor';

/** ISNet's prediction for one normalized input; the runtime loads only here, inside the worker, on first use. */
export async function runModel(
  model: Uint8Array<ArrayBuffer>,
  input: Float32Array<ArrayBuffer>,
): Promise<Float32Array> {
  const { InferenceSession, Tensor } = await import('onnxruntime-web/wasm');
  const session = await InferenceSession.create(model, {
    executionProviders: ['wasm'],
  });
  try {
    const feeds = {
      [session.inputNames[0]]: new Tensor('float32', input, [
        1,
        3,
        MODEL_SIZE,
        MODEL_SIZE,
      ]),
    };
    const outputs = await session.run(feeds);
    const { data } = outputs[session.outputNames[0]];
    if (!(data instanceof Float32Array)) {
      throw new Error('The segmentation model returned no float32 prediction');
    }
    return data;
  } finally {
    await session.release();
  }
}
