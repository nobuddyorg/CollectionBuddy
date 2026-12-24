/** Every reason the function gives for not answering, and its HTTP status. */
export const REFUSAL_STATUS = {
  bad_request: 400,
  signed_out: 401,
  switched_off: 403,
  owner_off: 403,
  no_access: 403,
  photo_too_large: 413,
  unsupported_photo: 415,
  account_limit: 429,
  project_limit: 429,
  no_answer: 502,
  not_configured: 503,
  timeout: 504,
} as const;

export type RefusalCode = keyof typeof REFUSAL_STATUS;

export class Refusal extends Error {
  readonly code: RefusalCode;

  constructor(code: RefusalCode) {
    super(code);
    this.code = code;
  }
}

/** `timeout` when `AbortSignal.timeout()` ended a call, `no_answer` for any other failure to reach it. */
export function refusalOfFailedCall(error: unknown): Refusal {
  const timedOut = error instanceof Error && error.name === 'TimeoutError';
  return new Refusal(timedOut ? 'timeout' : 'no_answer');
}
