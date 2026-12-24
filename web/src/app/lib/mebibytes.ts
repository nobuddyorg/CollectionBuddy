const BYTES_PER_MEBIBYTE = 1024 ** 2;

/** Bytes as MiB for reading: whole from 10 up, to one decimal below. */
export function mebibytes(bytes: number): number {
  const exact = bytes / BYTES_PER_MEBIBYTE;
  return exact < 10 ? Math.round(exact * 10) / 10 : Math.round(exact);
}
