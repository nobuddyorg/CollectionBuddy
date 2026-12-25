// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FINGERPRINT_MODEL } from './fingerprint';
import { fingerprintModel, segmentationModel } from './modelFiles';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe.each([
  {
    name: 'segmentationModel',
    model: segmentationModel,
    file: 'isnet-general-use-fp16.onnx',
    cache: 'cb-segmentation-model',
  },
  {
    name: 'fingerprintModel',
    model: fingerprintModel,
    file: 'dinov2-small-int8.onnx',
    cache: 'cb-fingerprint-model',
  },
])('$name', ({ model, file, cache }) => {
  it("comes from the site's own models folder, under its base path, and keeps a cache of its own", () => {
    vi.stubEnv('NEXT_PUBLIC_SEGMENTATION_MODEL_PATH', '');
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '/CollectionBuddy');

    expect(model()).toEqual({
      url: `${location.origin}/CollectionBuddy/models/${file}`,
      cache,
    });
  });

  it('comes from the site root without a base path', () => {
    vi.stubEnv('NEXT_PUBLIC_SEGMENTATION_MODEL_PATH', '');
    vi.stubEnv('NEXT_PUBLIC_BASE_PATH', undefined);

    expect(model().url).toBe(`${location.origin}/models/${file}`);
  });

  it('comes from NEXT_PUBLIC_SEGMENTATION_MODEL_PATH when that is set', () => {
    vi.stubEnv(
      'NEXT_PUBLIC_SEGMENTATION_MODEL_PATH',
      'https://assets.example.test/cb/',
    );

    expect(model().url).toBe(`https://assets.example.test/cb/${file}`);
  });
});

it('serves the very model whose name the fingerprints are stored under', () => {
  const file = new URL(fingerprintModel().url).pathname.split('/').at(-1);

  expect(file).toBe(`${FINGERPRINT_MODEL}.onnx`);
});
