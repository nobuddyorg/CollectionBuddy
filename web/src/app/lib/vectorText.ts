/** pgvector's text form, at the half precision `halfvec` keeps anyway, so the request carries no digits it would drop. */
export function toVectorText(fingerprint: ArrayLike<number>): string {
  return `[${Array.from(fingerprint, (value) => Number(value.toPrecision(4))).join(',')}]`;
}
