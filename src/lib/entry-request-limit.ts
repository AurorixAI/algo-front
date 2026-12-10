/**
 * ONE request of a student's entry step may not hang for good (READY-1 Ф-1): a dead socket on a phone would hold the button
 * until the browser's own timeout.  The limit of a request is 15 s, but never longer than what is left of the step's window
 * (30 s stays the main limit).  A request cut by its own limit is a lost answer - `ApiError` status 0, the same as «no network»:
 * `retryWithin` asks again, and the page first asks the code / the session whether the first try went through.
 * A request cut by the OUTER signal (the whole check ran out) is handed on untouched: the page reads `signal.aborted`.
 */
import { ApiError, timeoutSignal } from "./api";

export const ENTRY_REQUEST_LIMIT_MS = 15_000;
const MIN_LIMIT_MS = 1_000;
const LOST_MESSAGE = "Не удалось подключиться к сервису. Проверьте соединение и повторите попытку.";

export async function withRequestLimit<T>(
  run: (signal: AbortSignal | undefined) => Promise<T>,
  options: { deadline?: number; outer?: AbortSignal; now?: () => number } = {},
): Promise<T> {
  const now = options.now ?? Date.now;
  const left = options.deadline === undefined ? ENTRY_REQUEST_LIMIT_MS : options.deadline - now();
  const own = timeoutSignal(Math.max(MIN_LIMIT_MS, Math.min(ENTRY_REQUEST_LIMIT_MS, left)));
  let signal = own.signal;
  if (options.outer && own.signal) {
    signal = typeof AbortSignal.any === "function" ? AbortSignal.any([options.outer, own.signal]) : own.signal;
  }
  try {
    return await run(signal);
  } catch (error) {
    if (options.outer?.aborted) throw error;
    if (own.signal?.aborted) throw new ApiError(0, LOST_MESSAGE);
    throw error;
  } finally {
    own.done();
  }
}
