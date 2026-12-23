import { describe, expect, it } from 'vitest';

import {
  encodingFor,
  extensionForType,
  storedEncoding,
  typeForArchivePath,
} from './photoType';

describe('encodingFor', () => {
  it('keeps WebP where the canvas encoded it', () => {
    expect(encodingFor('image/webp', 'opaque')).toBe('image/webp');
  });

  // WebKit answers a WebP request with PNG; a null blob reads as no type at all.
  it.each(['image/png', ''])(
    'falls back to JPEG when the probe gave "%s"',
    (probed) => {
      expect(encodingFor(probed, 'opaque')).toBe('image/jpeg');
    },
  );

  it('keeps WebP for a transparent cut-out, whose alpha WebP carries', () => {
    expect(encodingFor('image/webp', 'transparent')).toBe('image/webp');
  });

  // JPEG has no alpha channel: a cut-out's background would come back white.
  it.each(['image/png', ''])(
    'falls back to PNG for a transparent cut-out when the probe gave "%s"',
    (probed) => {
      expect(encodingFor(probed, 'transparent')).toBe('image/png');
    },
  );

  it('still falls back to JPEG for an opaque photo', () => {
    expect(encodingFor('image/png', 'opaque')).toBe('image/jpeg');
  });
});

// What a browser's encoder writes first: 'RIFF', a size, 'WEBP', then the first chunk's name, size and flags.
const webpHeader = (chunk: string, flags: number) =>
  Uint8Array.from([
    ...Buffer.from(`RIFF\0\0\0\0WEBP${chunk}\x0a\0\0\0`, 'latin1'),
    flags,
  ]);

describe('storedEncoding', () => {
  it('reads a WebP with an alpha channel as a cut-out', () => {
    expect(storedEncoding('image/webp', webpHeader('VP8X', 0x10))).toBe(
      'transparent',
    );
  });

  // Chromium writes the extended header for an opaque photo too, with its other flags.
  it('reads a WebP whose extended header has no alpha as opaque', () => {
    expect(storedEncoding('image/webp', webpHeader('VP8X', 0x20))).toBe(
      'opaque',
    );
  });

  it('reads a plain WebP as opaque, whatever its image data holds there', () => {
    expect(storedEncoding('image/webp', webpHeader('VP8 ', 0x10))).toBe(
      'opaque',
    );
  });

  // The app stores a PNG only for a cut-out, where the browser has no WebP encoder.
  it('reads a PNG as a cut-out', () => {
    expect(storedEncoding('image/png', new Uint8Array(21))).toBe('transparent');
  });

  it('reads a JPEG as opaque', () => {
    expect(storedEncoding('image/jpeg', new Uint8Array(21))).toBe('opaque');
  });

  it('reads a file too short to have a header as opaque', () => {
    expect(storedEncoding('image/webp', Uint8Array.from([1, 2, 3]))).toBe(
      'opaque',
    );
  });
});

describe('extensionForType', () => {
  it.each([
    ['image/webp', '.webp'],
    ['image/jpeg', '.jpg'],
    ['image/png', '.png'],
  ])('names %s files %s', (type, extension) => {
    expect(extensionForType(type)).toBe(extension);
  });

  it.each(['image/gif', '', 'toString'])(
    'refuses "%s", which the bucket does not accept',
    (type) => {
      expect(() => extensionForType(type)).toThrow(
        `The photo bucket does not accept "${type}"`,
      );
    },
  );
});

describe('typeForArchivePath', () => {
  it.each([
    ['photos/001-a/1.webp', 'image/webp'],
    ['photos/001-a/1.jpg', 'image/jpeg'],
    ['photos/001-a/1.JPEG', 'image/jpeg'],
    ['photos/001-a/1.png', 'image/png'],
  ])('reads %s as %s', (path, type) => {
    expect(typeForArchivePath(path)).toBe(type);
  });

  it.each(['photos/001-a/1.gif', 'photos/001-a.webp/1', 'photos/001-a/1'])(
    'refuses %s',
    (path) => {
      expect(() => typeForArchivePath(path)).toThrow(
        `Not a photograph the bucket accepts: ${path}`,
      );
    },
  );
});
