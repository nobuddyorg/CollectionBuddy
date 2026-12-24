/** Long enough for the bucket's 5 MiB cap on a slow uplink; the database gives up on a statement after 8 s. */
const REQUEST_TIMEOUT_MS = 120_000;

/** `fetch`, ended after two minutes: a browser sets no limit of its own, so a stalled upload would hang an import and its Cancel. A caller's own signal is left alone, as `AbortSignal.any` is missing before Safari 17.4. */
export const fetchWithTimeout: typeof fetch = (input, init) =>
  fetch(input, {
    ...init,
    signal: init?.signal ?? AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
