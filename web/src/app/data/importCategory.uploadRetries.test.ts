import { describe, expect, it, vi } from 'vitest';

import { importCategory } from './importCategory';
import {
  type UploadImage,
  buildArchive,
  fakeCreateImage,
  baseFakes,
} from './importCategory.test-support';

describe('importCategory, retrying a photograph', () => {
  it('retries a failed photo upload before giving up and skipping it', async () => {
    let calls = 0;
    const uploadImage = vi.fn(async () => {
      calls++;
      return calls < 3 ? { error: new Error('flaky') } : { error: null };
    }) as unknown as UploadImage;
    const archive = await buildArchive();
    vi.useFakeTimers();
    try {
      const promise = importCategory({
        file: archive,
        ...baseFakes(),
        uploadImage,
      });
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await promise;
      expect(result.photoCount).toBe(1);
      expect(result.skippedPhotoCount).toBe(0);
      // 2 failures + 1 success for the full upload, then 1 more (fresh attempt counter) for the thumbnail.
      expect(calls).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('spaces retries with exponential backoff and gives up after exactly 3 attempts', async () => {
    let calls = 0;
    const uploadErrors: Error[] = [];
    const uploadImage = vi.fn(async () => {
      calls++;
      const error = new Error('storage down');
      uploadErrors.push(error);
      return { error };
    }) as unknown as UploadImage;
    const archive = await buildArchive();
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const promise = importCategory({
        file: archive,
        ...baseFakes(),
        uploadImage,
      });

      // Attempt 0 fires immediately, with no delay beforehand.
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toBe(1);

      // Attempt 1 waits a 500ms base delay -- not before, not instantly.
      await vi.advanceTimersByTimeAsync(499);
      expect(calls).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toBe(2);

      // Attempt 2 waits double that (1000ms): exponential, not flat or decreasing.
      await vi.advanceTimersByTimeAsync(999);
      expect(calls).toBe(2);
      await vi.advanceTimersByTimeAsync(1);
      expect(calls).toBe(3);

      // No 4th attempt: PHOTO_UPLOAD_ATTEMPTS is 3, not more.
      await vi.advanceTimersByTimeAsync(10_000);
      expect(calls).toBe(3);

      const result = await promise;
      expect(result.photoCount).toBe(0);
      expect(result.skippedPhotoCount).toBe(1);
      const loggedError = (consoleError.mock.calls[0] as unknown[])[2] as Error;
      expect(loggedError.message).toBe('Could not upload photograph');
      // The 3rd (final) attempt's own error, not the 1st or 2nd's.
      expect(loggedError.cause).toBe(uploadErrors[2]);
    } finally {
      vi.useRealTimers();
      consoleError.mockRestore();
    }
  });

  // The path is this photograph's alone, so a retry that finds an object there finds its own.
  it.each([
    ['an HTTP 400 with its own code', { status: 400, statusCode: '409' }],
    ['an HTTP 409', { status: 409 }],
  ])(
    'keeps a photograph whose upload landed though its answer was lost, the duplicate sent as %s',
    async (_name, duplicate) => {
      const written = new Set<string>();
      const uploadImage = vi.fn(async (path: string) => {
        if (written.has(path)) return { error: duplicate };
        written.add(path);
        return { error: new Error('connection lost after the object landed') };
      }) as unknown as UploadImage;
      const createImage = fakeCreateImage();
      const archive = await buildArchive();
      vi.useFakeTimers();
      try {
        const promise = importCategory({
          file: archive,
          ...baseFakes(),
          uploadImage,
          createImage,
        });
        await vi.advanceTimersByTimeAsync(10_000);
        const result = await promise;

        expect(result.photoCount).toBe(1);
        expect(result.skippedPhotoCount).toBe(0);
        // Each first answer is lost: two uploads of the full size, two of the thumbnail.
        expect(uploadImage).toHaveBeenCalledTimes(4);
        const [pathFull, pathThumb] = [...written];
        expect(createImage).toHaveBeenCalledExactlyOnceWith(
          expect.objectContaining({
            path_full: pathFull,
            path_thumb: pathThumb,
          }),
        );
      } finally {
        vi.useRealTimers();
      }
    },
  );

  it('skips a photograph whose very first upload meets an object, which is none of its own', async () => {
    const uploadImage = vi.fn(async () => ({
      error: { status: 400, statusCode: '409', message: 'Duplicate' },
    })) as unknown as UploadImage;
    const createImage = fakeCreateImage();
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    const result = await importCategory({
      file: await buildArchive(),
      ...baseFakes(),
      uploadImage,
      createImage,
    });

    expect(result.skippedPhotoCount).toBe(1);
    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(createImage).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });

  it('records a photograph again when no answer to its row arrived', async () => {
    const createImage = vi
      .fn()
      .mockResolvedValueOnce({ error: { code: '' }, status: 0 })
      .mockResolvedValueOnce({ error: null, status: 201 });
    const archive = await buildArchive();
    vi.useFakeTimers();
    try {
      const promise = importCategory({
        file: archive,
        ...baseFakes(),
        createImage,
      });
      await vi.advanceTimersByTimeAsync(10_000);

      expect((await promise).photoCount).toBe(1);
      expect(createImage).toHaveBeenCalledTimes(2);
      expect(createImage.mock.calls[1]).toEqual(createImage.mock.calls[0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('does not retry an upload Storage refuses for good, such as one over the size cap', async () => {
    const refusal = {
      status: 400,
      statusCode: '413',
      message: 'The object exceeded the maximum allowed size',
    };
    const uploadImage = vi.fn(async () => ({
      error: refusal,
    })) as unknown as UploadImage;
    const archive = await buildArchive();
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});

    const result = await importCategory({
      file: archive,
      ...baseFakes(),
      uploadImage,
    });

    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(result.skippedPhotoCount).toBe(1);
    const loggedError = (consoleError.mock.calls[0] as unknown[])[2] as Error;
    expect(loggedError.cause).toBe(refusal);
    consoleError.mockRestore();
  });

  it('keeps retrying a server error Storage reports under an HTTP 400', async () => {
    let calls = 0;
    const uploadImage = vi.fn(async () => {
      calls++;
      return calls < 3
        ? { error: { status: 400, statusCode: '500', message: 'internal' } }
        : { error: null };
    }) as unknown as UploadImage;
    const archive = await buildArchive();
    vi.useFakeTimers();
    try {
      const promise = importCategory({
        file: archive,
        ...baseFakes(),
        uploadImage,
      });
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await promise;
      expect(result.photoCount).toBe(1);
      // Two server errors and a success for the full size, then the thumbnail.
      expect(calls).toBe(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('still counts the photograph a success when only its thumbnail fails to upload', async () => {
    const uploadImage = vi.fn(async (path: string) =>
      path.endsWith('.thumb.webp')
        ? { error: new Error('thumb storage down') }
        : { error: null },
    ) as unknown as UploadImage;
    const createImage = fakeCreateImage();
    const archive = await buildArchive();
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.useFakeTimers();
    try {
      const promise = importCategory({
        file: archive,
        ...baseFakes(),
        uploadImage,
        createImage,
      });
      await vi.advanceTimersByTimeAsync(10_000);
      const result = await promise;
      expect(result.photoCount).toBe(1);
      expect(result.skippedPhotoCount).toBe(0);
      expect(consoleWarn).toHaveBeenCalledWith(
        'Thumbnail upload failed:',
        expect.any(Error),
      );
      // No usable thumbnail, so the row records none -- not the full photo's path standing in.
      expect(createImage).toHaveBeenCalledWith(
        expect.objectContaining({ path_thumb: null }),
      );
    } finally {
      vi.useRealTimers();
      consoleWarn.mockRestore();
    }
  });
});
