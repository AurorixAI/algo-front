/**
 * ONE rule for «the server is busy, ask again» on the two places where a crowd meets a narrow door (READY-1, ALGO-74):
 * the student's entry into a diagnostic (a class opens one link at once) and the print of an exam (one browser prints one
 * file at a time).  Nothing else uses it, and nothing nests it: a request made inside `retryWithin` must not repeat itself
 * (api() has `noRepeat` for it) - otherwise the number of requests is a product, not a sum.
 *
 * What is repeated: a refusal that carries no work (429 / 503, no answer at all = status 0) whose `Retry-After` is short
 * (<= LONG_RETRY_AFTER_S) or absent (an old nginx answers 503 without it).  A long `Retry-After` is a counter of the
 * server (failed codes, the diagnostic limit): waiting seconds does not help, the person reads the server's own sentence.
 * The pause is `Retry-After` kept inside [minWaitS, maxWaitS], times a random 0.5..1.5 - always, so a class does not come
 * back in one wave.  The whole step has a time window: repeats stop when the next pause would end after it, so the
 * window matters more than the number of tries.
 */

/** A `Retry-After` longer than this is a counter, not a busy moment: not repeated. */
export const LONG_RETRY_AFTER_S = 10;

export interface BusyRetryPolicy {
  /** The pause (seconds) is the server's `Retry-After` kept between these two; without it, `defaultWaitS`. */
  minWaitS: number;
  maxWaitS: number;
  defaultWaitS: number;
  /** The window of the whole step, ms. */
  windowMs: number;
  /** Tries in all, the first one included. */
  maxTries: number;
}

/** Student entry: a step (view the code, confirm, create / resolve the session) is at most 6 requests and 30 s. */
export const ENTRY_RETRY: BusyRetryPolicy = { minWaitS: 1, maxWaitS: 4, defaultWaitS: 2, windowMs: 30_000, maxTries: 6 };
/** Print of an exam: one document at a time, the tenth waits ~10 documents; 180 s by the clock, not by the count. */
export const PRINT_RETRY: BusyRetryPolicy = { minWaitS: 3, maxWaitS: 10, defaultWaitS: 5, windowMs: 180_000, maxTries: Number.POSITIVE_INFINITY };

/** Thrown by a `run` that has used its own request budget: `retryWithin` hands the carried error on and stops. */
export class GiveUp extends Error {
  constructor(public readonly reason: unknown) {
    super("give up");
    this.name = "GiveUp";
  }
}

const fieldOf = (error: unknown, name: "status" | "retryAfter"): unknown => ((error ?? {}) as Record<string, unknown>)[name];

/** A refusal worth asking again: no answer (0), or 429 / 503 with a short or no `Retry-After`. */
export function isBusyRefusal(error: unknown): boolean {
  const status = fieldOf(error, "status");
  if (status === 0) return true;
  if (status !== 429 && status !== 503) return false;
  const retryAfter = fieldOf(error, "retryAfter");
  return typeof retryAfter !== "number" || !Number.isFinite(retryAfter) || retryAfter <= LONG_RETRY_AFTER_S;
}

/** The pause before the next try, ms: `Retry-After` kept in the policy bounds, times 0.5..1.5.  `random` is injected by tests. */
export function busyDelayMs(error: unknown, policy: BusyRetryPolicy, random: () => number = Math.random): number {
  const raw = fieldOf(error, "retryAfter");
  const seconds = typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : policy.defaultWaitS;
  const kept = Math.min(Math.max(seconds, policy.minWaitS), policy.maxWaitS);
  return Math.round(kept * 1000 * (0.5 + random()));
}

export interface BusyRetryOptions {
  /** Tests inject the world; the page uses the real ones. */
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
  /** The end of the window (ms of `now`); default `now() + policy.windowMs`.  Two steps of one check may share it. */
  deadline?: number;
  /** Called before each pause: the screen shows its calm «wait» text. */
  onWait?: (error: unknown, delayMs: number) => void;
  /** The screen was left (a new code, an unmounted page): stop asking. */
  shouldStop?: () => boolean;
  signal?: AbortSignal;
}

const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Run `run`; on a busy refusal wait and run it again - inside the window and the number of tries; the last error is handed on. */
export async function retryWithin<T>(run: (attempt: number) => Promise<T>, policy: BusyRetryPolicy, options: BusyRetryOptions = {}): Promise<T> {
  const sleep = options.sleep ?? realSleep;
  const now = options.now ?? Date.now;
  const deadline = options.deadline ?? now() + policy.windowMs;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await run(attempt);
    } catch (error) {
      if (error instanceof GiveUp) throw error.reason;
      if (attempt >= policy.maxTries || !isBusyRefusal(error) || options.shouldStop?.()) throw error;
      const delay = busyDelayMs(error, policy, options.random);
      if (now() + delay >= deadline) throw error;
      options.onWait?.(error, delay);
      await sleep(delay);
      if (options.signal?.aborted) throw error;
    }
  }
}
