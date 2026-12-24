/** The database gives up on a statement after 8 s, so whatever takes this long has stalled. */
const REQUEST_TIMEOUT_MS = 120_000;

/** Longer for a photo, as an import sends six at once over one uplink; storage-js wraps each in a form. */
const UPLOAD_TIMEOUT_MS = 300_000;

const limitFor = (body: BodyInit | null | undefined) =>
  body instanceof FormData ? UPLOAD_TIMEOUT_MS : REQUEST_TIMEOUT_MS;

/** `fetch` with a time limit, as a browser sets none: a stalled upload would hang an import and its Cancel. A caller's own signal is left alone, as `AbortSignal.any` is missing before Safari 17.4. */
export const fetchWithTimeout: typeof fetch = async (input, init) => {
  if (init?.signal) return fetch(input, init);
  try {
    return await fetch(input, {
      ...init,
      signal: AbortSignal.timeout(limitFor(init?.body)),
    });
  } catch (error: unknown) {
    const { name, message } = error as DOMException;
    if (name !== 'TimeoutError') throw error;
    // postgrest-js repeats a failed read three times, but never an aborted one.
    throw new DOMException(message, 'AbortError');
  }
};
