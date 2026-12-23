import { extensionOf } from './exportFormat';

// The types the item-images bucket accepts (0007_storage.sql), each with the extension a Storage path names it by.
const EXTENSION_BY_TYPE = {
  'image/webp': '.webp',
  'image/jpeg': '.jpg',
  'image/png': '.png',
} as const;

type StoredPhotoType = keyof typeof EXTENSION_BY_TYPE;

const TYPE_BY_EXTENSION: Record<string, StoredPhotoType> = {
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
};

/** `transparent` for a cut-out, whose see-through background JPEG would fill in white. */
export type PhotoEncoding = 'opaque' | 'transparent';

/** A photo on its way to an entry; `opaque` unless it is a cut-out. */
export type PhotoUpload = { file: File; encoding?: PhotoEncoding };

/** WebP where the canvas can encode it; elsewhere JPEG, or PNG where transparency must survive. Both the bucket accepts. */
export function encodingFor(
  probedType: string,
  encoding: PhotoEncoding,
): 'image/webp' | 'image/jpeg' | 'image/png' {
  if (probedType === 'image/webp') return 'image/webp';
  return encoding === 'transparent' ? 'image/png' : 'image/jpeg';
}

/** Enough of a stored photo to tell a cut-out by. */
export const PHOTO_HEADER_BYTES = 21;

// WebP's extended header: 'VP8X' at byte 12, and the alpha flag in byte 20 (developers.google.com/speed/webp/docs/riff_container).
const WEBP_ALPHA_FLAG = 0x10;

/** How a stored photo was encoded, from its type and first bytes: only a cut-out is kept as PNG, or as WebP with alpha. */
export function storedEncoding(
  type: string,
  header: Uint8Array,
): PhotoEncoding {
  if (type === 'image/png') return 'transparent';
  const chunk = String.fromCharCode(...header.slice(12, 16));
  const hasAlpha = chunk === 'VP8X' && (header[20] & WEBP_ALPHA_FLAG) !== 0;
  return hasAlpha ? 'transparent' : 'opaque';
}

/** `.webp`, `.jpg` or `.png`: what a derivative is stored under, after the type its encoder actually produced. */
export function extensionForType(type: string): string {
  if (!Object.hasOwn(EXTENSION_BY_TYPE, type)) {
    throw new Error(`The photo bucket does not accept "${type}"`);
  }
  return EXTENSION_BY_TYPE[type as StoredPhotoType];
}

/** The type an archived photograph is stored as, read off the extension its export named it by. */
export function typeForArchivePath(path: string): StoredPhotoType {
  const extension = extensionOf(path).toLowerCase();
  if (!Object.hasOwn(TYPE_BY_EXTENSION, extension)) {
    throw new Error(`Not a photograph the bucket accepts: ${path}`);
  }
  return TYPE_BY_EXTENSION[extension];
}
