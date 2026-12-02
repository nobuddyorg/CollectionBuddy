import { beforeEach, describe, expect, it, vi } from 'vitest';

const runtime = vi.hoisted(() => ({
  create: vi.fn(),
  tensors: [] as unknown[][],
}));
vi.mock('onnxruntime-web/wasm', () => ({
  InferenceSession: { create: runtime.create },
  Tensor: class {
    constructor(...args: unknown[]) {
      runtime.tensors.push(args);
    }
  },
}));

import { runModel } from './segmentationModel';

describe('runModel', () => {
  const release = vi.fn(async () => {});
  const run = vi.fn<(feeds: Record<string, unknown>) => Promise<unknown>>();

  beforeEach(() => {
    runtime.tensors.length = 0;
    release.mockClear();
    run.mockReset();
    runtime.create.mockReset().mockResolvedValue({
      inputNames: ['input_image'],
      outputNames: ['output_image'],
      run,
      release,
    });
  });

  it("feeds the input as ISNet's 1x3x1024x1024 float tensor on the wasm backend", async () => {
    const prediction = new Float32Array([0.5]);
    run.mockResolvedValue({ output_image: { data: prediction } });
    const model = new Uint8Array([1]);
    const input = new Float32Array(3);

    const result = await runModel(model, input);

    expect(result).toBe(prediction);
    expect(runtime.create).toHaveBeenCalledWith(model, {
      executionProviders: ['wasm'],
    });
    expect(runtime.tensors).toEqual([['float32', input, [1, 3, 1024, 1024]]]);
    expect(Object.keys(run.mock.calls[0][0])).toEqual(['input_image']);
    expect(release).toHaveBeenCalledOnce();
  });

  it('releases the session even when the model fails', async () => {
    run.mockRejectedValue(new Error('out of memory'));

    await expect(
      runModel(new Uint8Array(), new Float32Array()),
    ).rejects.toThrow('out of memory');
    expect(release).toHaveBeenCalledOnce();
  });

  it('refuses a prediction that is not float32', async () => {
    run.mockResolvedValue({ output_image: { data: new Uint8Array([1]) } });

    await expect(
      runModel(new Uint8Array(), new Float32Array()),
    ).rejects.toThrow('no float32 prediction');
  });
});
