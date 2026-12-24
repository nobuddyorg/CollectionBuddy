import { Refusal } from './refusal.ts';

export const MAX_PHOTO_BYTES = 1024 * 1024;

// String.fromCharCode takes its bytes as arguments, and a whole photograph would overflow the stack.
const CHUNK_BYTES = 0x8000;

const startsWith = (bytes: Uint8Array, signature: number[], offset = 0) =>
  signature.every((byte, index) => bytes[offset + index] === byte);

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff];
const RIFF = [0x52, 0x49, 0x46, 0x46];
const WEBP = [0x57, 0x45, 0x42, 0x50];

/** The type its first bytes show, whatever name and type the upload claims. */
function photoType(bytes: Uint8Array): string {
  if (startsWith(bytes, PNG)) return 'image/png';
  if (startsWith(bytes, JPEG)) return 'image/jpeg';
  if (startsWith(bytes, RIFF) && startsWith(bytes, WEBP, 8))
    return 'image/webp';
  throw new Refusal('unsupported_photo');
}

/** The photograph as the model takes it: a data URI. */
export function photoDataUri(bytes: Uint8Array): string {
  if (bytes.length > MAX_PHOTO_BYTES) throw new Refusal('photo_too_large');
  const type = photoType(bytes);
  let binary = '';
  for (let start = 0; start < bytes.length; start += CHUNK_BYTES)
    binary += String.fromCharCode(
      ...bytes.subarray(start, start + CHUNK_BYTES),
    );
  return `data:${type};base64,${btoa(binary)}`;
}
