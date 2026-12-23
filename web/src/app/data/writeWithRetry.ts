import { isRetryableStatus, retryWithBackoff } from '../lib/backoff';
import { checkCancelled } from './importCancellation';
import { isQuotaExceeded } from './quota';

/** The SQLSTATE of a row that a unique index or primary key already holds. */
export const UNIQUE_VIOLATION = '23505';

const WRITE_ATTEMPTS = 3;
const WRITE_RETRY_BASE_MS = 500;

/** What supabase-js sends back; `status` is 0 when no response arrived. */
type WriteAnswer = { error: { code?: string } | null; status: number };

/** Retries a write whose row ids or paths the caller chose, so repeating it can never store a second row; supabase-js itself retries only reads. */
export async function writeWithRetry({
  write,
  signal,
}: {
  write: () => PromiseLike<WriteAnswer>;
  signal?: AbortSignal;
}): Promise<WriteAnswer['error']> {
  let attempts = 0;
  return retryWithBackoff({
    maxAttempts: WRITE_ATTEMPTS,
    baseMs: WRITE_RETRY_BASE_MS,
    run: async () => {
      checkCancelled(signal);
      attempts += 1;
      const { error, status } = await write();
      // Only this write's own lost attempt can have stored the row the repeat meets.
      if (attempts > 1 && error?.code === UNIQUE_VIOLATION) {
        return { value: null, retry: false };
      }
      const mayPass = status === 0 || isRetryableStatus(status);
      // A quota refusal arrives as HTTP 507, which would otherwise count as a passing server error.
      return { value: error, retry: mayPass && !isQuotaExceeded(error) };
    },
  });
}
