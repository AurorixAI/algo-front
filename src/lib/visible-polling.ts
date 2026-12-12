/**
 * WC-C (F-A13): a background poll that works only while the tab is looked at: the timer skips a hidden tab and the tab
 * coming back asks at once (the dashboard, the exam hub and the administrator's pages do the same by hand).  Injectable,
 * so node:test drives it with a fake clock and a fake page.
 */
export interface VisiblePollEnv {
  setEvery: (run: () => void, ms: number) => unknown;
  clearEvery: (handle: unknown) => void;
  isVisible: () => boolean;
  /** `visibilitychange`; returns the unsubscribe. */
  onVisibilityChange: (run: () => void) => () => void;
}

/** Runs `run` every `ms` while the tab is visible and at once when it becomes visible again; the returned function stops it. */
export function startVisiblePolling(run: () => void, ms: number, env: VisiblePollEnv): () => void {
  const ifVisible = () => { if (env.isVisible()) run(); };
  const timer = env.setEvery(ifVisible, ms);
  const unsubscribe = env.onVisibilityChange(ifVisible);
  return () => {
    env.clearEvery(timer);
    unsubscribe();
  };
}

export function browserVisiblePollEnv(): VisiblePollEnv {
  return {
    setEvery: (run, ms) => window.setInterval(run, ms),
    clearEvery: (handle) => window.clearInterval(handle as number),
    isVisible: () => document.visibilityState === "visible",
    onVisibilityChange: (run) => {
      document.addEventListener("visibilitychange", run);
      return () => document.removeEventListener("visibilitychange", run);
    },
  };
}

/** The time a background read may take before it is abandoned (READY-1: a hung request must not block the polling for good). */
export const POLL_REQUEST_TIMEOUT_MS = 10_000;

export interface GuardedPollEnv {
  setTimer: (run: () => void, ms: number) => unknown;
  clearTimer: (handle: unknown) => void;
}

export interface GuardedPoll {
  /** Asks once, unless the previous ask is still going; `replace` (the person's own «retry») abandons the going one instead. Returns true when a request was started. */
  tick: (options?: { replace?: boolean }) => boolean;
  /** After `stop` no answer is delivered and the request in flight is cancelled. */
  stop: () => void;
}

/**
 * One poll at a time: a new ask is skipped while the previous one is in flight; every ask has a time limit and is cancelled
 * (AbortController) when it runs out - that ask ends as an error with `status: 504, timedOut: true`, so the quiet-failure rule
 * of `pollFailure` treats it as a busy server.  Asks are numbered: an answer that is not of the latest ask is dropped, so a late
 * answer never overwrites a newer one.
 */
export function createGuardedPoll<T>(
  task: (signal: AbortSignal) => Promise<T>,
  handlers: { onSuccess: (value: T) => void; onError: (error: unknown) => void; onSettled?: () => void },
  options: { timeoutMs?: number; env?: GuardedPollEnv } = {},
): GuardedPoll {
  const timeoutMs = options.timeoutMs ?? POLL_REQUEST_TIMEOUT_MS;
  const env: GuardedPollEnv = options.env ?? {
    setTimer: (run, ms) => setTimeout(run, ms),
    clearTimer: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
  };
  let latest = 0;
  let inFlight: AbortController | null = null;
  let stopped = false;

  const tick = (tickOptions: { replace?: boolean } = {}): boolean => {
    if (stopped) return false;
    if (inFlight && !tickOptions.replace) return false;
    inFlight?.abort();
    const seq = ++latest;
    const controller = new AbortController();
    inFlight = controller;
    let timedOut = false;
    const timer = env.setTimer(() => { timedOut = true; controller.abort(); }, timeoutMs);
    const finish = () => {
      env.clearTimer(timer);
      if (inFlight === controller) inFlight = null;
    };
    const isCurrent = () => !stopped && seq === latest;
    void (async () => {
      try {
        // The ask ends when the limit runs out even if the task itself ignores the signal (a repeat's sleep, a stuck promise).
        const aborted = new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true }));
        aborted.catch(() => {});
        const value = await Promise.race([task(controller.signal), aborted]);
        finish();
        if (isCurrent()) handlers.onSuccess(value);
      } catch (error) {
        finish();
        if (isCurrent()) handlers.onError(timedOut ? Object.assign(new Error("The request timed out"), { status: 504, timedOut: true }) : error);
      } finally {
        if (isCurrent()) handlers.onSettled?.();
      }
    })();
    return true;
  };

  const stop = () => {
    stopped = true;
    inFlight?.abort();
    inFlight = null;
  };
  return { tick, stop };
}
