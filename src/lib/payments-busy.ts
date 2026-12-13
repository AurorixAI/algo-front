/**
 * READY-1 ALGO-79 (R1-C 10.4): a busy server on a read of the «Оплаты» screen (`summary`, `status`, `income`) is a passing moment, not a broken page.
 * The server answers `503 {"code": "server_busy"}` with `Retry-After` (nothing was done).  The screen asks up to three times more, each after the time the server named, keeps the numbers
 * and rows it already has, and after the third refusal (ALGO-79 12.3: three quiet repeats) says ONE line with a button (`ServerBusyNotice`).  The server's own sentence is never shown.
 * The reads pass `ownRepeat` to `orgApi` so that `api()` does not repeat them a second time inside this one: the number of requests is two at most, not a product.
 */

/** The one line of the second refusal (the screen's own words; the server's text is technical). */
export const SERVER_BUSY_LINE = "Сервер занят. Повторите через несколько секунд";

/** ALGO-79 12.1: the list could not be re-read.  After the screen's OWN write the first sentence says what was done (the screen's existing success text), so the line is not read as «repeat the payment». */
export const LIST_NOT_UPDATED_LINE = "Список пока не обновился — сервер занят";
export const LIST_NOT_UPDATED_NO_WRITE = "Не удалось обновить список — сервер занят";
export const SUMMARY_NOT_UPDATED_LINE = "Сводка пока не обновилась — сервер занят";
export const SUMMARY_NOT_UPDATED_NO_WRITE = "Не удалось обновить сводку — сервер занят";
export const REFRESH_LIST_LABEL = "Обновить список";
export const REFRESH_SUMMARY_LABEL = "Обновить сводку";
/** The mark over the rows and the summary while they are older than the screen's own write. */
export const DATA_BEFORE_CHANGE_LINE = "Показаны данные до вашего изменения";
/** Quiet repeats of a busy read before the line is shown (by `Retry-After`). */
export const BUSY_REPEATS = 3;

/** «{done}. Список пока не обновился — сервер занят» after the screen's own write, the plain line without one. */
export function busyListText(done: string | null | undefined, what: "list" | "summary" = "list"): string {
  const tail = what === "list" ? LIST_NOT_UPDATED_LINE : SUMMARY_NOT_UPDATED_LINE;
  return done ? `${done}. ${tail}` : what === "list" ? LIST_NOT_UPDATED_NO_WRITE : SUMMARY_NOT_UPDATED_NO_WRITE;
}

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
 * `run()`; on a busy refusal wait the server's time and run it again, up to `repeats` times (three).  The last refusal (or any other failure) is handed on.
 * `onWait` is called before each pause (the screen keeps what it shows); `shouldStop` ends the wait without the next request (the screen was left).
 */
export async function readWithBusyRepeats<T>(
  run: () => Promise<T>,
  options: { sleep?: (ms: number) => Promise<void>; onWait?: () => void; shouldStop?: () => boolean; repeats?: number } = {},
): Promise<T> {
  const repeats = options.repeats ?? BUSY_REPEATS;
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      if (!isServerBusy(error) || attempt >= repeats) throw error;
      options.onWait?.();
      await (options.sleep ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms))))(busyWaitMs(error));
      if (options.shouldStop?.()) throw error;
    }
  }
}
