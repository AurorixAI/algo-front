/**
 * READY-1 ALGO-79 (R1-C 10.4): a busy server on a read of the «Оплаты» screen (`summary`, `status`, `income`) is a passing moment, not a broken page.
 * The server answers `503 {"code": "server_busy"}` with `Retry-After` (nothing was done).  The screen asks ONCE more after the time the server named, keeps the numbers
 * and rows it already has, and after a second refusal says ONE line with «Повторить» (`ServerBusyNotice`).  The server's own sentence is never shown.
 * The reads pass `ownRepeat` to `orgApi` so that `api()` does not repeat them a second time inside this one: the number of requests is two at most, not a product.
 */

/** The one line of the second refusal (the screen's own words; the server's text is technical). */
export const SERVER_BUSY_LINE = "Сервер занят. Повторите через несколько секунд";

const MIN_WAIT_S = 1;
const MAX_WAIT_S = 10;
const DEFAULT_WAIT_S = 2;

const fieldOf = (error: unknown, name: string): unknown => ((error ?? {}) as Record<string, unknown>)[name];

/** A 503 that carries the server's «busy» (the code or `Retry-After`); a 503 of anything else (a broken gateway without either) is shown as an ordinary failure. */
export function isServerBusy(error: unknown): boolean {
  if (fieldOf(error, "status") !== 503) return false;
  const retryAfter = fieldOf(error, "retryAfter");
  return fieldOf(error, "code") === "server_busy" || (typeof retryAfter === "number" && Number.isFinite(retryAfter));
}

/** The wait before the one repeat, ms: the server's `Retry-After` kept between 1 and 10 seconds, two without it. */
export function busyWaitMs(error: unknown): number {
  const raw = fieldOf(error, "retryAfter");
  const seconds = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : DEFAULT_WAIT_S;
  return Math.round(Math.min(Math.max(seconds, MIN_WAIT_S), MAX_WAIT_S) * 1000);
}

/**
 * `run()`; on a busy refusal wait the server's time and run it ONCE more.  A second refusal (or any other failure) is handed on.
 * `onWait` is called before the pause (the screen keeps what it shows); `shouldStop` ends the wait without the second request (the screen was left).
 */
export async function readWithOneBusyRepeat<T>(
  run: () => Promise<T>,
  options: { sleep?: (ms: number) => Promise<void>; onWait?: () => void; shouldStop?: () => boolean } = {},
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!isServerBusy(error)) throw error;
    options.onWait?.();
    await (options.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms))))(busyWaitMs(error));
    if (options.shouldStop?.()) throw error;
    return run();
  }
}
