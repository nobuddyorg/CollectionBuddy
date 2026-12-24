const BYTES_PER_MEBIBYTE = 1024 ** 2;

/** Bytes as MiB to one decimal, rounded up so that something stored never reads as 0. */
export function mebibytes(bytes: number): number {
  return Math.ceil((bytes * 10) / BYTES_PER_MEBIBYTE) / 10;
}
