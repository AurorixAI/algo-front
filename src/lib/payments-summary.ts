import { useEffect } from "react";
import { create } from "zustand";
import { orgApi } from "./api";
import { isServerBusy, readWithBusyRepeats } from "./payments-busy";
import { createGuardedPoll } from "./visible-polling";
import type { PaymentsSummary, PeriodMode } from "./payments";
import { useAuthStore } from "./store";

interface PaymentsSummaryState {
  /**
   * The server answered 200: the user may see money.  For the owner always; for an
   * administrator only after the owner enabled it.  Everything about payments (menu item,
   * banner, money blocks of the student card) is rendered only while this is true.
   */
  available: boolean;
  /** At least one answer (or failure) has been processed. */
  loaded: boolean;
  /** Memberships of the tab «Заканчивается оплата» / «Без долга»; the others are in `tabs`. */
  expiring: number;
  none: number;
  active: number;
  trackedTotal: number;
  periodMode: PeriodMode;
  /** The day the accounting starts (S0: the opening balances are checked against the day before it); null until the server sends it. */
  accountingStart: string | null;
  lessonsPerPayment: number | null;
  /** PAY-DUE 10.2: ONE meaning of the unpaid sum: the debt (the term has passed) and «К оплате» (still within it), each with its students; the nearest term in the server's words. */
  debtTotal: number;
  debtors: number | null;
  dueTotal: number;
  dueStudents: number | null;
  dueNearest: { date: string; text: string } | null;
  advanceTotal: number;
  /** PAY-TAILS Б1.1: the server's sub-line of the card «Аванс» and how many of its students have left (read by `lib/paytails.ts`; null - an older server). */
  advanceText: string | null;
  advanceLeftStudents: number | null;
  /** ALGO-95 п.5.2: the groups without the start of the lessons (the server's sentence and the groups); null - nothing to say / an older server. */
  lessonsStartOpen: LessonsStartOpen | null;
  /** The numbers of the tabs - STUDENTS, the server's (null until it sends them). */
  tabs: TabCounts | null;
  /** The term of the centre in days / lessons - READ ONLY here (PAY-DUE 10.6); null until the server sends it. */
  payDueDays: number | null;
  payDueLessons: number | null;
  /** «Не дольше N дней» of a package - the server's number (`pay_due_package_max_days`); null until it sends it (then the screen says nothing about it). */
  payDueMaxDays: number | null;
  paused: number;
  studentsPaused: number | null;
  studentsWithAdvance: number | null;
  priceMissing: number;
  /** Money-2 Т18: the debtors by the age of the debt (four baskets; empty from an older server). */
  debtAges: DebtAgeBasket[];
  /** ALGO-79 10.4: the last read was refused twice as «server is busy»; what the state holds is the older, kept answer (the screen says one line with «Повторить»). */
  busy: boolean;
  /** ALGO-79 12.2: …and that read was the one right after the screen's OWN write (`fresh`): the numbers are older than the write, the screen marks them. */
  busyOwn: boolean;
  /**
   * Re-read the summary; a failure never throws.  Without `force`, a call within a second
   * of the previous one is skipped (mount and route change fire together); pass `force`
   * after an action that changed the numbers.  A `force` call during a request queues exactly
   * one more read after it.  After a 403/404 nothing is requested again until `recheck`
   * (the 5-minute timer, saving the payment settings); `reset` (logout) forgets the refusal.
   * When the profile already says `payments_access: false` nothing is requested at all (no probe that
   * ends in a 403); a `recheck` then re-reads the profile first, so a right the owner has just given shows up.
   */
  refresh: (force?: boolean, options?: { recheck?: boolean; fresh?: boolean }) => Promise<void>;
  /** Forget everything (logout / another account). */
  reset: () => void;
}

import { debtAgesOf, type DebtAgeBasket } from "./debt-ages";
import { advanceSummaryOf } from "./paytails";
import { lessonsStartOpenOf, type LessonsStartOpen } from "./lessons-start";
import type { TabCounts } from "./payments";
const count = (value: unknown) => Math.max(0, Math.floor(Number(value) || 0));
/** A count the server may leave out: null when it is missing or not a number. */
const optionalCount = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null;

const EMPTY = {
  available: false,
  loaded: false,
  expiring: 0,
  none: 0,
  active: 0,
  trackedTotal: 0,
  periodMode: "calendar" as PeriodMode,
  accountingStart: null as string | null,
  lessonsPerPayment: null as number | null,
  debtTotal: 0,
  debtors: null as number | null,
  dueTotal: 0,
  dueStudents: null as number | null,
  dueNearest: null as { date: string; text: string } | null,
  advanceTotal: 0,
  advanceText: null as string | null,
  advanceLeftStudents: null as number | null,
  lessonsStartOpen: null as LessonsStartOpen | null,
  tabs: null as TabCounts | null,
  payDueDays: null as number | null,
  payDueLessons: null as number | null,
  payDueMaxDays: null as number | null,
  paused: 0,
  studentsPaused: null as number | null,
  studentsWithAdvance: null as number | null,
  priceMissing: 0,
  debtAges: [] as DebtAgeBasket[],
  busy: false,
  busyOwn: false,
};

let inFlight: Promise<void> | null = null;
let lastStartedAt = 0;
let warned = false;
/** The server answered 403/404: this user has no payments; stop asking until a recheck. */
let denied = false;
/** The profile said `payments_access: true` when that refusal came (the owner took the right back): only a changed profile lifts it. */
let deniedWhileProfileTrue = false;
/** A forced refresh asked for while one was in flight. */
let queued = false;
/** …and the one that was asked for was a read right after the screen's own write (`fresh`). */
let queuedFresh = false;
/** Bumped by `reset` so an answer that arrives after logout is dropped. */
let epoch = 0;
const MIN_GAP_MS = 1000;

/**
 * What the profile (`GET /auth/me`) says about money: `true` / `false`, or `null` when it says nothing
 * (an older server, a profile stored before the field existed, nobody signed in) - then the summary is asked for as before.
 */
export function paymentsAccessFromProfile(user: { payments_access?: unknown } | null | undefined): boolean | null {
  return typeof user?.payments_access === "boolean" ? user.payments_access : null;
}

/**
 * The user has no right to money, as far as anything on this device knows: the profile says `payments_access: false`, or the summary was
 * asked and refused.  A page of «Оплаты» (the list, the income, the prices, the openings, a receipt) asks the server for NOTHING while this
 * is true: every such request ends in a 403 that the browser prints as an error in the console (admin without the right, 28.10).
 * `false` while it is not known yet (a profile without the field: the page asks as it did before).
 */
export function moneyDeniedFor(user: { payments_access?: unknown } | null | undefined, summary: { loaded: boolean; available: boolean }): boolean {
  return paymentsAccessFromProfile(user) === false || (summary.loaded && !summary.available);
}

/** The hook of {@link moneyDeniedFor} for a page. */
export function useMoneyDenied(): boolean {
  const user = useAuthStore((state) => state.user);
  const loaded = usePaymentsSummary((state) => state.loaded);
  const available = usePaymentsSummary((state) => state.available);
  return moneyDeniedFor(user, { loaded, available });
}

/** Fields of the state that come from one summary answer: the server's numbers, read as they are (PAY-DUE 10.2). */
export function summaryToState(summary: Partial<PaymentsSummary> | null | undefined) {
  const lessons = Number(summary?.lessons_per_payment);
  const nearest = summary?.due_nearest;
  const debtors = optionalCount(summary?.debtors);
  const dueStudents = optionalCount(summary?.due_students);
  return {
    available: true,
    loaded: true,
    expiring: count(summary?.expiring),
    none: count(summary?.none),
    // `active` is already the whole «Без долга» tab (paid + free); `free` is a sub-count of it.
    active: count(summary?.active),
    trackedTotal: count(summary?.tracked_total),
    periodMode: (summary?.period_mode === "lessons" ? "lessons" : "calendar") as PeriodMode,
    accountingStart: typeof summary?.accounting_start_date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(summary.accounting_start_date) ? summary.accounting_start_date : null,
    lessonsPerPayment: Number.isInteger(lessons) && lessons > 0 ? lessons : null,
    debtTotal: count(summary?.debt_total),
    debtors,
    dueTotal: count(summary?.due_total),
    dueStudents,
    dueNearest: nearest && typeof nearest.text === "string" && nearest.text ? { date: String(nearest.date), text: nearest.text } : null,
    advanceTotal: count(summary?.advance_total),
    advanceText: advanceSummaryOf(summary).text,
    advanceLeftStudents: advanceSummaryOf(summary).leftStudents,
    lessonsStartOpen: lessonsStartOpenOf(summary),
    tabs: summary?.buckets
      // the numbers of the tabs are the server's `buckets` (STUDENTS, 14А.6); `students_paused` stays the badge of «На паузе» when the server sends it
      ? { debtors: optionalCount(summary.buckets.debtors), to_pay: optionalCount(summary.buckets.to_pay), expiring: optionalCount(summary.buckets.expiring), active: optionalCount(summary.buckets.active), advance: advanceSummaryOf(summary).students, paused: optionalCount(summary?.students_paused) ?? optionalCount(summary.buckets.paused) }
      : null,
    payDueDays: optionalCount(summary?.pay_due_days),
    payDueLessons: optionalCount(summary?.pay_due_lessons),
    payDueMaxDays: optionalCount(summary?.pay_due_package_max_days),
    paused: count(summary?.paused),
    studentsPaused: optionalCount(summary?.students_paused),
    studentsWithAdvance: optionalCount(summary?.students_with_advance),
    priceMissing: count(summary?.price_missing),
    debtAges: debtAgesOf(summary?.debt_ages),
  };
}

export const usePaymentsSummary = create<PaymentsSummaryState>((set, get) => ({
  ...EMPTY,
  reset: () => {
    epoch += 1;
    inFlight = null;
    denied = false;
    deniedWhileProfileTrue = false;
    queued = false;
    queuedFresh = false;
    lastStartedAt = 0;
    set({ ...EMPTY });
  },
  refresh: (force = false, options) => {
    let access = paymentsAccessFromProfile(useAuthStore.getState().user);
    if (access === false) {
      // The profile has the final word; whatever was remembered from the probe is forgotten (a later false -> true asks again).
      denied = false;
      deniedWhileProfileTrue = false;
      // The profile has already answered «no money for this user»: no request, the state of a refusal.
      const settle = (): void => {
        if (get().available || !get().loaded) set({ ...EMPTY, loaded: true });
      };
      if (!options?.recheck) {
        settle();
        return Promise.resolve();
      }
      // The timer / saving the settings: the owner may have given the right since the profile was read.
      const myEpoch = epoch;
      return useAuthStore.getState().refreshProfile()
        .then((outcome) => {
          if (myEpoch !== epoch) return undefined;
          access = outcome === "ok" ? paymentsAccessFromProfile(useAuthStore.getState().user) : false;
          if (access === false) {
            settle();
            return undefined;
          }
          return get().refresh(true, { ...options, recheck: false });
        })
        .catch(() => undefined);
    }
    // A profile that says «yes» outranks a refusal remembered from the probe (the right was given, the profile was reloaded) -
    // but not one that came while the profile already said «yes»: that is the right taken back, and the profile has to change first.
    if (access === true && !deniedWhileProfileTrue) denied = false;
    if (denied && !options?.recheck) return Promise.resolve();
    if (inFlight) {
      if (force) {
        queued = true;
        if (options?.fresh) queuedFresh = true;
      }
      return inFlight;
    }
    if (!force && Date.now() - lastStartedAt < MIN_GAP_MS) return Promise.resolve();
    lastStartedAt = Date.now();
    const myEpoch = epoch;
    // `fresh`: the read right after the screen's OWN write (the server takes no ready result); a busy 503 is asked once more after the server's time (lib/payments-busy.ts)
    const request = readWithBusyRepeats(() => orgApi.getPaymentsSummary({ fresh: options?.fresh, ownRepeat: true }), { shouldStop: () => myEpoch !== epoch })
      .then((summary) => {
        if (myEpoch !== epoch) return;
        denied = false;
        deniedWhileProfileTrue = false;
        set({ ...summaryToState(summary), busy: false, busyOwn: false });
      })
      .catch((error: unknown) => {
        if (myEpoch !== epoch) return;
        const status = (error as { status?: number } | null)?.status;
        if (status === 403 || status === 404) {
          // No right (or the flag is off, or an old server): no money anywhere, no alerts.
          denied = true;
          set({ ...EMPTY, loaded: true });
          if (access === true) {
            // The profile is out of date (the right was taken back in this session): read it once; no probe until its value changes.
            deniedWhileProfileTrue = true;
            void useAuthStore.getState().refreshProfile().catch(() => undefined);
          } else {
            deniedWhileProfileTrue = false;
          }
          return;
        }
        // The second «server is busy»: the older numbers stay, the screen says one line (ALGO-79 10.4).
        if (isServerBusy(error)) {
          set({ busy: true, busyOwn: Boolean(options?.fresh) });
          return;
        }
        // Network error / 5xx: keep what is known, so open dialogs and the menu do not vanish.
        if (!warned) {
          warned = true;
          console.warn("Payments summary is unavailable");
        }
      })
      .then(() => {
        if (myEpoch !== epoch) return undefined;
        inFlight = null;
        if (!queued) return undefined;
        queued = false;
        const fresh = Boolean(options?.fresh) || queuedFresh;
        queuedFresh = false;
        return get().refresh(true, { ...options, fresh });
      });
    inFlight = request;
    return request;
  },
}));

/**
 * Keeps the summary fresh while a layout of owner / administrator is mounted: on mount,
 * on every route change, when the tab becomes visible, and every 5 minutes.
 */
export function usePaymentsSummarySync(enabled: boolean, pathname: string | null | undefined): void {
  const refresh = usePaymentsSummary((state) => state.refresh);
  useEffect(() => {
    if (!enabled) return;
    void refresh();
  }, [enabled, pathname, refresh]);
  useEffect(() => {
    if (!enabled) return;
    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    document.addEventListener("visibilitychange", refreshIfVisible);
    // The timer is the only periodic way back after a refusal (the owner may have enabled the right).
    // ALGO-79 5.4: one ask at a time with a limit of its own (a hung ask never blocks the next), the same guard as the other polls of the product
    const poll = createGuardedPoll<void>(() => refresh(false, { recheck: true }), { onSuccess: () => undefined, onError: () => undefined }, { timeoutMs: 30_000 });
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") poll.tick();
    }, 5 * 60 * 1000);
    return () => {
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.clearInterval(timer);
      poll.stop();
    };
  }, [enabled, refresh]);
}
