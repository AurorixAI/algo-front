/**
 * LOGIC-A («деньги»): what the front knows about the opening balance of a membership, a pause, leaving / archiving with the
 * money settled, the money effect of a price change, the change of the billing mode, and a payment of a student who has left.
 * Contract: `tests/fixtures/logicA` (the frozen `logicA_contract.json` of the backend).
 *
 * The owner's vocabulary of 21.10 runs through every sentence: «Стоимость» (not «Начисление»), «Баланс» («Долг N» / «Аванс N» / «0»),
 * «Простить долг» / «Прощено».  The sentences that are about a calculation of the server (`PayoutState.text`, the summary of a
 * preview) are the server's; everything else is arranged here.  Pure: no React, no network.
 */
import { MONTHS_NOMINATIVE } from "./ru-calendar";
import { lessonNotMarkedOf, type LessonNotMarked } from "./lesson-not-marked";
import { formatMoneyInput, formatSignedMoney, NBSP, tidyMoneyText } from "./money-format";
import {
  formatDateRu,
  formatMoney,
  isIsoDate,
  MAX_MONEY,
  parseMoneyInput,
  REASON_MAX,
  REASON_MIN,
  diffPaymentSettings,
  paymentsScopeKeys,
  paymentModelOf,
  type MembershipPaymentRow,
  type PayMethod,
  type PaymentPreview,
  type PaymentSettings,
} from "./payments";
import { addIsoDays, daysBetween, daysBetweenInclusive, formatDayMonthRu } from "./business-time";
import { daysLabel, daysWord, lessonsWord, pluralRu } from "./plural";
import { REGIME_HINT_LINE } from "./regime-preview";
import { effectsOfAnswer, type TransferEffects } from "./transfer-effects";
import { othersOf, recalcOf, resultMoneyLines, type RecalcBlock } from "./paytails-contract";

const num = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
};
const arr = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);


// ── Shared: the money effect of a change of one membership ─────────────────

/** `ImpactMoney`: the ledger of the membership before and after the change, on the same day. */
export interface ImpactMoney {
  debt_before: number;
  debt_after: number;
  advance_before: number;
  advance_after: number;
  paid_until_before: string | null;
  paid_until_after: string | null;
  charged_delta: number;
  /** The deductions for lessons the centre cancelled: «after» minus «before» (Б11.51 С3'); absent from an old server, null without the right to money. */
  recalc_delta?: number | null;
  /** The forgiveness the period used: «after» minus «before»; the same absences.  (debt − advance) after − before = charged_delta − recalc_delta − forgiven_delta. */
  forgiven_delta?: number | null;
}

const optionalNum = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

export function normalizeImpact(raw: Partial<ImpactMoney> | null | undefined): ImpactMoney | null {
  if (!raw) return null;
  return {
    debt_before: num(raw.debt_before),
    debt_after: num(raw.debt_after),
    advance_before: num(raw.advance_before),
    advance_after: num(raw.advance_after),
    paid_until_before: raw.paid_until_before ?? null,
    paid_until_after: raw.paid_until_after ?? null,
    charged_delta: num(raw.charged_delta),
    recalc_delta: optionalNum(raw.recalc_delta),
    forgiven_delta: optionalNum(raw.forgiven_delta),
  };
}

/** «долг 213 000 сум» / «аванс 80 000 сум» / «0» from a debt and an advance. */
export function balanceWords(debt: number, advance: number): string {
  // the word and its sum are one piece (a no-break space): on a phone the chunk «долг 200 000 сум» does not break between the lines
  if (debt > 0) return `долг${NBSP}${formatMoney(debt)}`;
  if (advance > 0) return `аванс${NBSP}${formatMoney(advance)}`;
  return "0";
}

/** «Остаток: долг 20 000 сум → аванс 80 000 сум»; "" when nothing moves. */
export function impactBalanceLine(impact: ImpactMoney | null | undefined, wording: "rest" | "was" = "rest"): string {
  if (!impact) return "";
  const before = balanceWords(impact.debt_before, impact.advance_before);
  const after = balanceWords(impact.debt_after, impact.advance_after);
  if (before === after) return "";
  // PAY-TAILS Б11.50 Э3: «долга нет» instead of the bare «0» in the sentence of the past and the future
  const noDebt = (words: string) => (words === "0" ? "долга нет" : words);
  return wording === "was" ? `Было: ${noDebt(before)} → станет: ${noDebt(after)}` : `Остаток: ${before} → ${after}`;
}

/** «Оплачено до: 30.10.2026 → 03.11.2026»; "" when it does not move. */
export function impactPaidUntilLine(impact: ImpactMoney | null | undefined): string {
  if (!impact || impact.paid_until_after === impact.paid_until_before || !impact.paid_until_after) return "";
  return `Оплачено до: ${impact.paid_until_before ? `${formatDateRu(impact.paid_until_before)} → ` : ""}${formatDateRu(impact.paid_until_after)}`;
}

// ── Errors of the LOGIC-A routes ───────────────────────────────────────────

export interface FreshBalance {
  membership_id: string;
  debt: number;
  advance: number;
  /** S-W W1: how much of the advance the server lets go NOW (`FreshBalance.refundable` of a 409 `BALANCE_CHANGED`, `leave_service.py:278-281`): the number the leave window compares and sends back as `expected_refundable`. */
  refundable: number;
}

export interface LogicaError {
  code: string | null;
  /** The server's own Russian text. */
  message: string;
  dates: string[];
  students: Array<{ membership_id: string; student_name: string }>;
  fresh: FreshBalance[];
  debt: number | null;
  payoutId: string | null;
  /** Money-1 V3: `PRICE_BACKDATE_WITH_PAYMENTS` - the window may offer «Исправляю опечатку в цене». */
  canCorrect: boolean;
  /** ALGO-70: `PERIOD_CLOSED` - the person may reopen the month (the money right) and the sheet that closed it (`sheetId`): the notice links to it. */
  canReopen: boolean;
  sheetId: string | null;
  /** UZ-С4: `REASON_REQUIRED` whose words ALREADY ask for the reason («… укажите причину изменения остатка»): the server says so (`reasonAsked`), the screen never reads the words. */
  reasonAsked: boolean;
}

/** The refusal of a LOGIC-A call in one shape: the code, the server's words and the lists some codes carry. */
export function logicaError(error: unknown, fallback = "Не удалось выполнить действие"): LogicaError {
  const e = (error ?? {}) as { message?: string; code?: string; detail?: Record<string, unknown> | string | null };
  const detail = e.detail && typeof e.detail === "object" ? e.detail : null;
  const code = (e.code ?? (detail?.code as string | undefined) ?? null) || null;
  const message = String((detail?.message as string | undefined) || e.message || fallback).replace(/[.\s]+$/, "");
  return {
    code,
    message,
    dates: arr<string>(detail?.dates),
    students: arr<{ membership_id: string; student_name: string }>(detail?.students),
    fresh: arr<FreshBalance>(detail?.fresh).map((item) => ({ membership_id: String(item.membership_id), debt: num(item.debt), advance: num(item.advance), refundable: num(item.refundable) })),
    debt: detail?.debt === null || detail?.debt === undefined ? null : num(detail.debt),
    payoutId: (detail?.payout_id as string | null | undefined) ?? null,
    canCorrect: detail?.can_correct === true,
    canReopen: detail?.can_reopen === true,
    sheetId: typeof detail?.sheetId === "string" && detail.sheetId ? detail.sheetId : null,
    reasonAsked: detail?.reasonAsked === true,
  };
}

// ── Decision 1: opening balance («остаток на начало») ───────────────────────

/** The live opening balance (`OpeningOut`). */
export interface OpeningOut {
  id: string;
  membership_id: string;
  paid_until: string | null;
  debt_amount: number | null;
  debt_on: string | null;
  note: string | null;
  source: "import" | "manual" | "add";
  created_by_name: string | null;
  created_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
}

/** Body of «Добавить ученика» (`OpeningIn`) and of the PUT (`OpeningPut`: + note and reason). */
export interface OpeningIn {
  paid_until?: string | null;
  debt_amount?: number | null;
  debt_on?: string | null;
  /** 3..500; required when the opening replaces a live one on a membership that already has money (422 `REASON_REQUIRED`, nothing written). */
  reason?: string | null;
}

export interface OpeningPut extends OpeningIn {
  note?: string | null;
  reason?: string | null;
  /** LEDGER-FREEZE Б1: the debts the person saw in the block of the dry run. */
  confirmDebts?: Array<{ membershipId: string; debt: number }>;
}

export interface OpeningSaved {
  opening: OpeningOut | null;
  impact: ImpactMoney | null;
  dry_run: boolean;
  row: MembershipPaymentRow | null;
  /** Money-1 V4: `OPENING_OVER_PAYMENTS` - «У ученика уже есть оплаты на 600 000 сум — покрытие станет до 20.01» (the server's words). */
  warnings?: Array<{ code: string; message: string }>;
}

export interface OpeningFormValues {
  /** `YYYY-MM-DD` or "". */
  paidUntil: string;
  /** Digits with separators, as typed. */
  debt: string;
  /** `YYYY-MM-DD` or "". */
  debtOn: string;
  note: string;
  /** Required by the server when a replacement happens over money already taken (`REASON_REQUIRED`). */
  reason: string;
}

export const OPENING_TITLE = "Остаток на начало учёта";
export const OPENING_PAID_UNTIL_LABEL = "Оплачено до";
export const OPENING_PAID_UNTIL_HINT = "Ученик уже заплатил до этой даты — до запуска в ALGO. Эти дни не входят в стоимость и не превращаются в аванс.";
export const OPENING_DEBT_LABEL = "Долг на начало, сум";
export const OPENING_DEBT_ON_LABEL = "Долг на дату";
export const OPENING_DEBT_HINT = "Сколько ученик был должен до запуска в ALGO.";
export const OPENING_NOTE_MAX = 300;
export const OPENING_MIN_DATE = "2020-01-01";

export function emptyOpeningValues(): OpeningFormValues {
  return { paidUntil: "", debt: "", debtOn: "", note: "", reason: "" };
}

/** The form of an existing opening balance (the card edits it). */
export function openingValuesFrom(opening: { paid_until?: string | null; debt_amount?: number | null; debt_on?: string | null; note?: string | null } | null | undefined): OpeningFormValues {
  if (!opening) return emptyOpeningValues();
  return {
    paidUntil: opening.paid_until ?? "",
    debt: opening.debt_amount ? formatMoneyInput(opening.debt_amount) : "",
    debtOn: opening.debt_on ?? "",
    note: opening.note ?? "",
    reason: "",
  };
}

/** Nothing typed: «Добавить ученика» sends no opening, the card's PUT voids the live one. */
export function openingIsEmpty(values: Pick<OpeningFormValues, "paidUntil" | "debt" | "debtOn">): boolean {
  return !values.paidUntil && parseMoneyInput(values.debt) === null && !values.debtOn;
}

export interface OpeningContext {
  /** The day the membership starts (the enrolment).  null: not known here, the server checks. */
  enrolDate: string | null;
  /** The day the accounting starts (S0: the seam is the day before it). */
  accountingStart?: string | null;
  /** `L` as the server computed it (`OpeningRow.floor`): wins over the local rule when present. */
  floor?: string | null;
  today: string;
}

/**
 * S0 (22.10): `L = max(enrolDate, accountingStart − 1 day)`, the same as the server's `OpeningService.floor_of`.  «Оплачено до» is not
 * earlier than `L`, «Долг на дату» is not later.  A server-provided `floor` wins.  null: nothing known to compute it from.
 */
export function openingFloor(context: Pick<OpeningContext, "enrolDate" | "accountingStart" | "floor">): string | null {
  if (context.floor && isIsoDate(context.floor)) return context.floor;
  const seam = context.accountingStart && isIsoDate(context.accountingStart) ? addIsoDays(context.accountingStart, -1) : null;
  const days = [context.enrolDate, seam].filter((day): day is string => Boolean(day));
  return days.length ? days.sort().pop() ?? null : null;
}

/** The latest «Долг на дату»: `L` itself, but only when it is exact (the server's, or the enrolment is known); null: the server decides. */
export function openingDebtMax(context: Pick<OpeningContext, "enrolDate" | "accountingStart" | "floor">): string | null {
  return context.floor || context.enrolDate ? openingFloor(context) : null;
}

/** `L` is the seam (the day before the accounting start), not the enrolment: the hint says where the earlier days go. */
function floorIsSeam(floor: string, context: Pick<OpeningContext, "enrolDate" | "accountingStart">): boolean {
  return Boolean(context.accountingStart && isIsoDate(context.accountingStart) && floor === addIsoDays(context.accountingStart, -1));
}

/** The latest «Оплачено до» the server accepts: today + 366 days. */
export function openingPaidUntilMax(today: string): string {
  return addIsoDays(today, 366);
}

/** The first problem of the form, in words; null when it may be sent (an empty form is fine: there is nothing to record). */
export function validateOpening(values: OpeningFormValues, context: OpeningContext): string | null {
  if (openingIsEmpty(values)) return null;
  const debt = parseMoneyInput(values.debt);
  const floor = openingFloor(context);
  if (values.paidUntil) {
    if (!isIsoDate(values.paidUntil)) return "Укажите дату «Оплачено до»";
    if (floor && values.paidUntil < floor) {
      return floorIsSeam(floor, context)
        ? `«Оплачено до» — не раньше ${formatDateRu(floor)}: за более ранние дни внесите как долг`
        : `«Оплачено до» — не раньше ${formatDateRu(floor)}: дня зачисления`;
    }
    if (values.paidUntil > openingPaidUntilMax(context.today)) return "«Оплачено до» — не дальше чем на год вперёд";
  }
  if (debt !== null || values.debtOn) {
    if (debt === null) return "Укажите сумму долга или очистите дату долга";
    if (debt < 1) return "Долг должен быть больше нуля";
    if (debt > MAX_MONEY) return "Сумма долга слишком большая";
    if (!isIsoDate(values.debtOn)) return "Укажите, на какую дату был долг";
    if (values.debtOn < OPENING_MIN_DATE) return "Дата долга не раньше 01.01.2020";
    const debtMax = openingDebtMax(context);
    if (debtMax && values.debtOn > debtMax) {
      return context.enrolDate && debtMax === context.enrolDate
        ? `«Долг на дату» — не позже дня зачисления (${formatDateRu(debtMax)})`
        : `«Долг на дату» — не позже ${formatDateRu(debtMax)}: долг после начала учёта считается сам`;
    }
  }
  if (values.note.trim().length > OPENING_NOTE_MAX) return `Примечание не длиннее ${OPENING_NOTE_MAX} символов`;
  if (values.reason.trim().length > REASON_MAX) return `Причина не длиннее ${REASON_MAX} символов`;
  return null;
}

/** `OpeningIn` for «Добавить ученика» (null when nothing was typed). */
export function buildOpeningIn(values: OpeningFormValues): OpeningIn | null {
  if (openingIsEmpty(values)) return null;
  const debt = parseMoneyInput(values.debt);
  const body: OpeningIn = {
    paid_until: values.paidUntil || null,
    debt_amount: debt !== null && debt > 0 ? debt : null,
    debt_on: debt !== null && debt > 0 ? values.debtOn || null : null,
  };
  const reason = values.reason.trim();
  if (reason) body.reason = reason;
  return body;
}

/** The reason an add / return needs once the server said `REASON_REQUIRED` (3..500 characters); null when it is fine. */
export function validateOpeningReason(reason: string | null | undefined): string | null {
  const text = (reason ?? "").trim();
  if (text.length < REASON_MIN) return `Укажите причину (не короче ${REASON_MIN} символов)`;
  if (text.length > REASON_MAX) return `Причина не длиннее ${REASON_MAX} символов`;
  return null;
}

/** The server wants a reason (422 `REASON_REQUIRED`): a pause change that moves money, a replaced opening over money. */
export function isReasonRequired(error: { code?: string | null } | null | undefined): boolean {
  return error?.code === "REASON_REQUIRED";
}

/**
 * The line of a refusal `REASON_REQUIRED` of a write (spec 85): the server's words as they are.  A window whose line stands ABOVE the field of the reason (`fieldBelow`) may add «Укажите причину ниже.», but never
 * when the words already ask for the reason (`asked` = `reasonAsked` of the server: UZ-С4, the words are not read) - the request is not made twice.  A window whose line is UNDER the field says the server's words only.
 */
export function reasonRefusalText(message: string, fieldBelow: boolean, asked: boolean): string {
  return fieldBelow && !asked ? `${message}. Укажите причину ниже.` : message;
}

/** `OpeningPut`: all three empty = the live one is voided (the server needs the reason when money was taken). */
export function buildOpeningPut(values: OpeningFormValues): OpeningPut {
  const base = buildOpeningIn(values) ?? { paid_until: null, debt_amount: null, debt_on: null };
  const body: OpeningPut = { ...base };
  const note = values.note.trim();
  if (note) body.note = note;
  const reason = values.reason.trim();
  if (reason) body.reason = reason;
  return body;
}

/**
 * The live line under the fields: «Стоимость считается с 01.11. Оплачено до 31.10. Долг на начало: 250 000 сум.»
 * The cost of the study is counted from the day after «Оплачено до», or from the enrolment.
 */
export function openingLine(values: OpeningFormValues, context: Pick<OpeningContext, "enrolDate">): string {
  if (openingIsEmpty(values)) return "";
  const parts: string[] = [];
  const from = values.paidUntil && isIsoDate(values.paidUntil) ? addIsoDays(values.paidUntil, 1) : context.enrolDate;
  if (from) parts.push(`Стоимость считается с ${formatDayMonthRu(from)}.`);
  if (values.paidUntil && isIsoDate(values.paidUntil)) parts.push(`Оплачено до ${formatDayMonthRu(values.paidUntil)}.`);
  const debt = parseMoneyInput(values.debt);
  if (debt !== null && debt > 0) parts.push(`Долг на начало: ${formatMoney(debt)}${values.debtOn && isIsoDate(values.debtOn) ? ` на ${formatDayMonthRu(values.debtOn)}` : ""}.`);
  return parts.join(" ");
}

/** The summary of a live opening for the card: «Оплачено до 31.10.2026 (до ALGO) · долг на начало 250 000 сум на 30.09.2026». */
export function openingSummary(opening: { paid_until?: string | null; debt_amount?: number | null; debt_on?: string | null } | null | undefined): string {
  if (!opening) return "";
  const parts: string[] = [];
  if (opening.paid_until) parts.push(`оплачено до ${formatDateRu(opening.paid_until)} (до ALGO)`);
  if (opening.debt_amount) parts.push(`долг на начало ${formatMoney(opening.debt_amount)}${opening.debt_on ? ` на ${formatDateRu(opening.debt_on)}` : ""}`);
  const text = parts.join(" · ");
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : "";
}

/** What the change does to the money of the membership, line by line (the preview of the PUT and the answer of the void). */
export function openingImpactLines(impact: ImpactMoney | null | undefined): string[] {
  const lines = [impactBalanceLine(impact), impactPaidUntilLine(impact)].filter(Boolean);
  if (impact && impact.charged_delta !== 0) lines.push(`Стоимость: ${impact.charged_delta < 0 ? "−" : "+"}${formatMoney(Math.abs(impact.charged_delta))}`);
  return lines;
}

// ── Decision 2: pause ───────────────────────────────────────────────────────

export const PAUSE_MAX_DAYS = 366;
export const PAUSE_REASON_MAX = 300;

export interface PauseOut {
  id: string;
  membership_id: string;
  first_day: string;
  last_day: string;
  days: number;
  reason: string | null;
  created_by_name: string | null;
  created_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
  /** PAY-TAILS Б11.33 п.1: a leaving / transfer / archive cut the pause - its days cannot be changed (409 `PAUSE_CLOSED_BY_LEAVE`); the reason can, and the pause can be taken off whole. */
  days_locked?: boolean;
  /** The server's calm sentence of that case (the same as the refusal); null when `days_locked` is not true. */
  days_locked_text?: string | null;
}

export interface PauseLessonMark {
  date: string;
  marks: string | null;
}

/**
 * Б11.39 С1' / Б11.40: one row of «что изменилось в начислении по периодам» - the words and the numbers are the SERVER's (the screen adds nothing up).  `label`: the days the change touched
 * («24.11–30.11»); `lessons` null = the period is not counted by lessons (the row says days); `lessons_passed` only where days RETURN into the cost; `amount` null for a role without the right to money.
 */
export interface ChargeRow {
  label: string;
  first_day: string;
  last_day: string;
  days: number;
  lessons: number | null;
  lessons_passed: number | null;
  amount: number | null;
  /** Б11.43 п. 1 (step 8.14.10): the first paid day of a period the action MOVES across the working day (it has not begun in the bill after it); null on every other row. */
  period_begins?: string | null;
  /** Б11.45 (step 8.14.12): what the move of that period takes out of the bill today (below zero) or puts back (above zero); null on every other row and for a role without money. */
  deferred?: number | null;
  /** Б11.45: the server's name of that period («Декабрь», «15.11–14.12»), capitalised; filled only with `period_begins`. */
  period_label?: string | null;
}

/** Б11.40 С3': the days of the change that fall into a period which is not charged yet (no sum): one record. */
export interface ChargeLater {
  first_day: string;
  last_day: string;
  label: string;
}

export interface PauseSaved {
  pause: PauseOut;
  impact: ImpactMoney | null;
  lessons: { excluded: PauseLessonMark[]; attended: PauseLessonMark[] };
  /** Owner only: the months whose saved sheet goes «Есть изменения». */
  payroll: { months: string[]; saved_sheets_changed: number } | null;
  dry_run: boolean;
  row: MembershipPaymentRow | null;
  /** Money-2 T9: what the pause does in the OTHER groups of the student (the sentence of the server; only with the right to money). */
  other_groups_text?: string | null;
  /** Б11.39 С1' (step 8.14.9): absent on an old server - the window then shows the old one line. */
  charge_rows?: ChargeRow[] | null;
  charge_later?: ChargeLater | null;
}

export interface PauseVoided {
  pause: PauseOut;
  impact: ImpactMoney | null;
  row: MembershipPaymentRow | null;
  other_groups_text?: string | null;
  charge_rows?: ChargeRow[] | null;
  charge_later?: ChargeLater | null;
}

export interface PauseFormValues {
  first: string;
  last: string;
  reason: string;
}

export function emptyPauseValues(today: string): PauseFormValues {
  return { first: today, last: "", reason: "" };
}

/** Б11.47: the day «С» of a new pause over live ones: the first free day not before today (inside a live pause - the day after its last day; taken by the next one - after it too). */
export function firstFreePauseDay(list: PauseOut[] | null | undefined, today: string): string {
  const live = arr<PauseOut>(list).filter((pause) => !pause.voided_at);
  let day = today;
  for (let guard = 0; guard <= live.length; guard += 1) {
    const hit = live.find((pause) => pause.first_day <= day && day <= pause.last_day);
    if (!hit) break;
    day = addIsoDays(hit.last_day, 1);
  }
  return day;
}

/** Number of days of a pause, both ends included (0 for a broken range). */
export function pauseDays(first: string, last: string): number {
  if (!isIsoDate(first) || !isIsoDate(last) || last < first) return 0;
  return daysBetweenInclusive(first, last);
}

export function validatePause(values: PauseFormValues, today: string): string | null {
  if (!isIsoDate(values.first)) return "Укажите, с какого дня пауза";
  if (!isIsoDate(values.last)) return "Укажите, по какой день пауза";
  if (values.last < values.first) return "Пауза заканчивается раньше, чем начинается";
  if (pauseDays(values.first, values.last) > PAUSE_MAX_DAYS) return `Пауза не длиннее ${PAUSE_MAX_DAYS} дней`;
  if (values.reason.trim().length > PAUSE_REASON_MAX) return `Причина не длиннее ${PAUSE_REASON_MAX} символов`;
  return null;
}

export function buildPauseBody(values: PauseFormValues): { first_day: string; last_day: string; reason?: string } {
  const body: { first_day: string; last_day: string; reason?: string } = { first_day: values.first, last_day: values.last };
  const reason = values.reason.trim();
  if (reason) body.reason = reason;
  return body;
}

/** Б11.39 Э6: the quiet lines UNDER the block of money (and under the old one line): «Оплачено до станет 09.11.» and the debt / advance line - `impact` only, so only for a role that sees money. */
export function pauseCalcTail(impact: ImpactMoney | null | undefined): string[] {
  const lines: string[] = [];
  // Б11.51 С3': what else moves the debt - the deductions for the lessons the centre cancelled and the forgiveness; the server's two numbers, the sentences are the screen's
  const recalc = impact?.recalc_delta ?? 0;
  if (recalc !== 0) lines.push(recalc < 0 ? `Перерасчёт за уроки, отменённые центром, стал меньше на ${formatMoney(Math.abs(recalc))}.` : `Перерасчёт за уроки, отменённые центром, стал больше на ${formatMoney(Math.abs(recalc))}.`);
  const forgiven = impact?.forgiven_delta ?? 0;
  if (forgiven !== 0) lines.push(forgiven < 0 ? `Прощение покрывает на ${formatMoney(Math.abs(forgiven))} меньше.` : `Прощение покрывает на ${formatMoney(Math.abs(forgiven))} больше.`);
  if (impact && impact.paid_until_after && impact.paid_until_after !== impact.paid_until_before) lines.push(`Оплачено до станет ${formatDayMonthRu(impact.paid_until_after)}.`);
  const balance = impactBalanceLine(impact, "was");
  if (balance) lines.push(balance);
  return lines;
}

/**
 * The OLD calculation under the form (an old server without `charge_rows`, a personal period, packages): «За дни паузы платить не нужно: 10 дней, −200 000 сум. Место в группе сохраняется.
 * Оплачено до станет 09.11.» - the money part only for a role that sees money (`impact` is null otherwise).
 */
export function pauseCalcLines(saved: Pick<PauseSaved, "pause" | "impact" | "other_groups_text"> | null | undefined): string[] {
  if (!saved) return [];
  const { pause, impact } = saved;
  const days = pause.days || pauseDays(pause.first_day, pause.last_day);
  const head = impact && impact.charged_delta !== 0
    ? `За дни паузы платить не нужно: ${daysLabel(days)}, ${impact.charged_delta < 0 ? "−" : "+"}${formatMoney(Math.abs(impact.charged_delta))}.`
    : `За дни паузы платить не нужно: ${daysLabel(days)}.`;
  return [`${head} Место в группе сохраняется.`, ...pauseCalcTail(impact)];
}

/** What a block of money of a pause is about: a pause being set, a running one ended today, a pause taken off whole. */
export type PauseMoneyAction = "set" | "end" | "void";

export interface PauseMoneyModel {
  /** By the ACTION, not by the sign (Б11.40 Э5'): «За эти уроки платить не нужно» for a new pause, «За эти уроки снова нужно платить» for an ending and a void. */
  heading: string | null;
  rows: Array<{ key: string; label: string; amount: string | null }>;
  /** «Итого» under a line: two rows and more, for a role that sees money. */
  total: string | null;
  /** Б11.45: one quiet line per period the action moves across the working day («Декабрь: 514 000 сум появятся в долге 04.12, после паузы.»). */
  deferrals: string[];
  /** The days of the change that fall into a period not charged yet - one quiet line. */
  later: string | null;
  /** «Место в группе сохраняется.» - only when a pause is set. */
  note: string | null;
}

/**
 * «24.11–30.11 · 3 урока», «… · 6 уроков, из них 3 уже прошли», «… · 4 дня» (the period is not counted by lessons): the label of the server and the counts of the server.  A row of a period the action
 * MOVES across the working day (Б11.45) is an ordinary row: the difference of its price; what the move takes out of / puts back into the bill today is the quiet line `chargeDeferralText` under the rows.
 */
export function chargeRowLabel(row: ChargeRow): string {
  const count = row.lessons !== null && row.lessons !== undefined ? `${row.lessons} ${lessonsWord(row.lessons)}` : `${row.days} ${daysWord(row.days)}`;
  const passed = row.lessons_passed && row.lessons_passed > 0 ? `, из них ${row.lessons_passed} уже ${pluralRu(row.lessons_passed, "прошёл", "прошли", "прошли")}` : "";
  return `${row.label} · ${count}${passed}`;
}

/** A row that is written in the list: with a sum - not zero; for a role without money (`amount` null) - one that has lessons (or is counted by days). */
function chargeRowShown(row: ChargeRow): boolean {
  if (row.amount === null || row.amount === undefined) return row.lessons !== 0;
  return row.amount !== 0 && row.lessons !== 0;
}

/**
 * Б11.45 / Б11.49: the quiet line of a period that has `period_label` (the server's words, capitalised, put FIRST): «Декабрь: 514 000 сум появятся в долге 04.12, после паузы.» /
 * «Декабрь: 514 000 сум снова в долге с 01.12.»; a role without money (`deferred` null): «Декабрь: оплата появится в долге 04.12, после паузы.» (the begin is after the working day) / «Декабрь: оплата снова в долге с 01.12.».
 */
export function chargeDeferralText(row: ChargeRow, today: string): string | null {
  if (!row.period_label || !row.period_begins) return null;
  const from = formatDayMonthRu(row.period_begins);
  if (row.deferred === null || row.deferred === undefined) return row.period_begins > today ? `${row.period_label}: оплата появится в долге ${from}, после паузы.` : `${row.period_label}: оплата снова в долге с ${from}.`;
  if (row.deferred === 0) return null;
  const sum = formatMoney(Math.abs(row.deferred));
  return row.deferred < 0 ? `${row.period_label}: ${sum} появятся в долге ${from}, после паузы.` : `${row.period_label}: ${sum} снова в долге с ${from}.`;
}

/**
 * Б11.39 Э6 + Б11.40 С1'-С5', Э5'-Э6' + Б11.45: the block of money of a pause, from the answer of the server (a dry run or the real one).  `null` = the old one line stays: no `charge_rows`
 * (an old server), or nothing to say (a personal period, packages, a period without lessons in the changed days).  «Итого» is the sum of the rows written above it (the server keeps «Σ amount + Σ deferred = charged_delta»).
 */
export function pauseMoneyModel(saved: { charge_rows?: ChargeRow[] | null; charge_later?: ChargeLater | null; impact?: ImpactMoney | null } | null | undefined, action: PauseMoneyAction, today: string): PauseMoneyModel | null {
  if (!saved) return null;
  const all = arr<ChargeRow>(saved.charge_rows);
  const rows = all.filter(chargeRowShown);
  const deferrals = all.map((row) => chargeDeferralText(row, today)).filter((line): line is string => line !== null);
  const later = saved.charge_later && saved.charge_later.label ? saved.charge_later : null;
  if (rows.length === 0 && deferrals.length === 0 && !later) return null;
  const set = action === "set";
  const withSums = rows.filter((row) => row.amount !== null && row.amount !== undefined);
  return {
    heading: rows.length > 0 ? (set ? "За эти уроки платить не нужно" : "За эти уроки снова нужно платить") : null,
    rows: rows.map((row, index) => ({ key: `${row.first_day}-${row.last_day}-${index}`, label: chargeRowLabel(row), amount: row.amount === null || row.amount === undefined ? null : formatSignedMoney(row.amount) })),
    total: withSums.length >= 2 && withSums.length === rows.length ? formatSignedMoney(withSums.reduce((total, row) => total + (row.amount ?? 0), 0)) : null,
    deferrals,
    later: later ? `${later.label} — следующий период: ${set ? "за эти дни тоже платить не нужно" : "за эти дни снова нужно платить"}.` : null,
    note: set ? "Место в группе сохраняется." : null,
  };
}

/** The warnings of a pause: a backdated one (lessons are not counted for anybody), attended lessons, the saved payroll sheets. */
export function pauseWarnings(saved: Pick<PauseSaved, "pause" | "lessons" | "payroll"> | null | undefined, today: string): string[] {
  if (!saved) return [];
  const out: string[] = [];
  const { pause } = saved;
  if (pause.first_day < today) {
    const to = pause.last_day < today ? pause.last_day : addIsoDays(today, -1);
    const range = to === pause.first_day ? formatDayMonthRu(to) : `${formatDayMonthRu(pause.first_day)}–${formatDayMonthRu(to)}`;
    out.push(to === pause.first_day
      ? `Пауза в прошлом: урок ${range} ученик не оплачивает, преподавателю он не засчитывается.`
      : `Пауза в прошлом: уроки ${range} ученик не оплачивает, преподавателю они не засчитываются.`);
  }
  const attended = arr<PauseLessonMark>(saved.lessons?.attended);
  if (attended.length > 0) out.push(attendedText(attended.map((item) => item.date)));
  const changed = saved.payroll?.saved_sheets_changed ?? 0;
  if (changed > 0) {
    out.push(`Зарплата за ${arr<string>(saved.payroll?.months).map(monthWordShort).join(", ") || "месяц"} изменится — потом сохраните новую сумму`);
  }
  return out;
}

function monthWordShort(key: string): string {
  return MONTHS_NOMINATIVE[Number(key.slice(5, 7)) - 1] ?? key;
}

/** «Ученик был отмечен на уроках 12.10, 14.10 — на эти даты паузу поставить нельзя». */
export function attendedText(dates: string[]): string {
  return `Ученик был отмечен на уроках ${dates.map(formatDayMonthRu).join(", ")} — на эти даты паузу поставить нельзя`;
}

/** «На паузе до 20.10» — the chip of a list and of the card. */
export function pausedChipText(paused: { from: string; to: string } | null | undefined): string {
  return paused?.to ? `На паузе до ${formatDayMonthRu(paused.to)}` : "На паузе";
}

/** A pause that is on today (the window's «Закончить сегодня» shortens it to yesterday) vs one that has not begun (taken off whole, «Снять паузу целиком»). */
export function pauseEndAction(pause: Pick<PauseOut, "first_day" | "last_day">, today: string): "end" | "cancel" | null {
  if (pause.last_day < today) return null;
  return pause.first_day < today ? "end" : "cancel";
}

/** The day a running pause is shortened to: yesterday. */
export function pauseEndDay(today: string): string {
  return addIsoDays(today, -1);
}

/** The pauses worth listing in the dialog: not cancelled, the freshest first. */
export function livePauses(list: PauseOut[] | null | undefined): PauseOut[] {
  return arr<PauseOut>(list).filter((pause) => !pause.voided_at).sort((a, b) => (a.first_day < b.first_day ? 1 : -1));
}

/** Б11.39 Э4: «с 17.11 по 30.11 · 14 дней» - the days of a pause; the year is written (to both dates) when one of them is not in the year of `today`. */
export function pauseFacts(pause: Pick<PauseOut, "first_day" | "last_day" | "days">, today: string): string {
  const days = pause.days || pauseDays(pause.first_day, pause.last_day);
  const otherYear = pause.first_day.slice(0, 4) !== today.slice(0, 4) || pause.last_day.slice(0, 4) !== today.slice(0, 4);
  const write = otherYear ? formatDateRu : formatDayMonthRu;
  return `${pauseDates(pause, write)} · ${daysLabel(days)}`;
}

/** «с 17.11 по 30.11» - the days without the count (the collapsed row of a pause); the year as in `pauseFacts`. */
export function pauseSpan(pause: Pick<PauseOut, "first_day" | "last_day">, today: string): string {
  const otherYear = pause.first_day.slice(0, 4) !== today.slice(0, 4) || pause.last_day.slice(0, 4) !== today.slice(0, 4);
  const write = otherYear ? formatDateRu : formatDayMonthRu;
  return pauseDates(pause, write);
}

/** Б11.50 Э5: the days of a pause in words: «с 17.11 по 30.11», and ONE day is just «30.11» (never «с 30.11 по 30.11»). */
function pauseDates(pause: Pick<PauseOut, "first_day" | "last_day">, write: (iso: string) => string): string {
  return pause.first_day === pause.last_day ? write(pause.first_day) : `с ${write(pause.first_day)} по ${write(pause.last_day)}`;
}

/** A pause that is on today (it began, its last day is not over) vs one that has not begun. */
export function pauseIsRunning(pause: Pick<PauseOut, "first_day" | "last_day">, today: string): boolean {
  return pause.first_day <= today && pause.last_day >= today;
}

/**
 * Б11.39 Э1 / Э4 / Э5 + Б11.40 Э4': what the window of a pause lists.  `cards` - the pauses the window was opened for: alive ones (not taken off, the last day not before today; the running one first, then the planned
 * ones by the first day) of a student in the group; for a student who has LEFT only the pauses with locked days (they can still be taken off whole).  `past` - the rest, the newest first (rows without actions,
 * except the one with locked days: its sentence and «Снять паузу целиком»).
 */
export function pauseGroups(list: PauseOut[] | null | undefined, today: string, participating: boolean): { cards: PauseOut[]; past: PauseOut[] } {
  const live = arr<PauseOut>(list).filter((pause) => !pause.voided_at);
  const isCard = (pause: PauseOut) => (participating ? pause.last_day >= today : pause.days_locked === true);
  const cards = live.filter(isCard).sort((a, b) => {
    if (participating) {
      const ar = a.first_day <= today ? 0 : 1;
      const br = b.first_day <= today ? 0 : 1;
      if (ar !== br) return ar - br;
      return a.first_day < b.first_day ? -1 : a.first_day > b.first_day ? 1 : 0;
    }
    return a.first_day < b.first_day ? 1 : -1;
  });
  const past = live.filter((pause) => !isCard(pause)).sort((a, b) => (a.first_day < b.first_day ? 1 : a.first_day > b.first_day ? -1 : 0));
  return { cards, past };
}

/** «с 11.10 по 20.10 · 10 дней · уехал к родственникам». */
export function pauseLine(pause: Pick<PauseOut, "first_day" | "last_day" | "days" | "reason">): string {
  const days = pause.days || pauseDays(pause.first_day, pause.last_day);
  return `${pauseDates(pause, formatDayMonthRu)} · ${daysLabel(days)}${pause.reason ? ` · ${pause.reason}` : ""}`;
}

// ── F9: leaving a group / archive with the money settled ───────────────────

export type SettleAction = "keep" | "writeoff" | "refund";

export interface LeaveMoney {
  /** everything unpaid after the action (the server's `unpaid`: a debt and a sum in term together) */
  unpaid: number;
  /** The part of `unpaid` that is a DEBT after the action (the rest is a sum «к оплате» that stays within its term). */
  debt_amount: number;
  due_amount: number;
  advance: number;
  /** S-W W1: how much of the advance goes back at THIS leaving (the server's `LeaveMoney.refundable`): the limit of «Вернуть» and the number sent as `expected_refundable`; the server decides, the screen does not take it from the advance. */
  refundable: number;
  paid_until: string | null;
  charged_after_leave: number;
  individual_price_ends: boolean;
}

export interface LeaveMembership {
  membership_id: string;
  group_id: string;
  group_name: string;
  /** Null for a role that does not see money: the dialog only says there are settlements. */
  money: LeaveMoney | null;
  has_open_balance: boolean;
  allowed: SettleAction[];
  /** Money-2 T3 / PAY-DUE 10.5: what ENDS with the stay and what STAYS unpaid after it, in the words of the server by the state AFTER the action (null: the server said nothing - the screen says nothing about it, LESSONS 151). */
  effects: TransferEffects | null;
  /** PAY-TAILS Б1.3: «что было → что станет» (the lines of the server; null - the charge does not change) and what the closing does to the student's OTHER groups. */
  recalc: RecalcBlock | null;
  others: string[];
  /** Pack 6 (T3), the words of the window in the server's voice (only the money roles; null: an older server / no debt / no right): «Останется долг 120 000 сум», «Оставить долг» + «оплатить можно и после ухода», «Простить 120 000 сум». */
  debtLine: string | null;
  keepLabel: string | null;
  keepHint: string | null;
  forgiveLabel: string | null;
  /** Pack 6 (T3): the reference lines under «Подробнее» (the individual price, the prices of the future, the pauses, the other groups); `null` - the server does not send the field (an older server: the old lines stand where they were), `[]` - nothing to show. */
  details: string[] | null;
}

export interface LeavePreview {
  as_of: string;
  memberships: LeaveMembership[];
  /** LEDGER-FREEZE Б3: a lesson that has begun is not marked - the probe says it (the save refuses with 409 `LESSON_NOT_MARKED`); null: nothing stops the leave (an older server sends nothing). */
  lessonNotMarked?: LessonNotMarked | null;
}

export interface SettleItem {
  membership_id: string;
  action: SettleAction;
  /** PAY-TAILS Б5.1: what the person saw, for EVERY membership (also «оставить»): everything unpaid, the advance and the business day of the probe; the server refuses «Сумма изменилась, откройте окно заново» when any of them differs. */
  expected_unpaid?: number | null;
  expected_advance?: number | null;
  expected_as_of?: string | null;
  expected_refundable?: number | null;
  method?: Exclude<PayMethod, "unknown"> | null;
  reason?: string | null;
}

export interface SettledOut {
  membership_id: string;
  action: SettleAction;
  amount: number;
  refund_id: string | null;
  writeoff_id: string | null;
}

const wordOrNull = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value.trim() : null);

export function normalizeLeavePreview(raw: unknown): LeavePreview {
  const data = (raw ?? {}) as Partial<LeavePreview>;
  return {
    as_of: String(data.as_of ?? ""),
    lessonNotMarked: lessonNotMarkedOf((raw as { lessonNotMarked?: unknown } | null | undefined)?.lessonNotMarked),
    memberships: arr<LeaveMembership>(data.memberships).map((item) => ({
      membership_id: String(item.membership_id),
      group_id: String(item.group_id),
      group_name: String(item.group_name ?? ""),
      money: item.money
        ? {
            unpaid: num(item.money.unpaid),
            debt_amount: item.money.debt_amount === undefined ? num(item.money.unpaid) : num(item.money.debt_amount),
            due_amount: num(item.money.due_amount),
            advance: num(item.money.advance),
            refundable: num(item.money.refundable),
            paid_until: item.money.paid_until ?? null,
            charged_after_leave: num(item.money.charged_after_leave),
            individual_price_ends: Boolean(item.money.individual_price_ends),
          }
        : null,
      has_open_balance: Boolean(item.has_open_balance),
      allowed: arr<SettleAction>(item.allowed).length > 0 ? arr<SettleAction>(item.allowed) : ["keep"],
      effects: effectsOfAnswer({ effects: (item as { effects?: unknown }).effects }),
      recalc: recalcOf(item),
      others: othersOf(item),
      debtLine: wordOrNull((item as { debtLine?: unknown }).debtLine),
      keepLabel: wordOrNull((item as { keepLabel?: unknown }).keepLabel),
      keepHint: wordOrNull((item as { keepHint?: unknown }).keepHint),
      forgiveLabel: wordOrNull((item as { forgiveLabel?: unknown }).forgiveLabel),
      details: Array.isArray((item as { details?: unknown }).details) ? ((item as { details: unknown[] }).details).filter((line): line is string => typeof line === "string" && line.trim() !== "").map((line) => line.trim()) : null,
    })),
  };
}

/** The choice of the owner for one membership (the dialog starts from «keep»). */
export interface SettleChoice {
  action: SettleAction;
  /** «Вернуть аванс»: how the money was given back. */
  method: Exclude<PayMethod, "unknown"> | null;
  /** «Простить N сум»: the reason, 3..500 characters. */
  reason: string;
}

export function defaultSettleChoice(): SettleChoice {
  return { action: "keep", method: null, reason: "" };
}

/** What the dialog says for one membership — the three blocks of the spec and the two without money. */
export type SettleKind = "none" | "hidden" | "debt" | "advance";

export function settleKind(membership: LeaveMembership): SettleKind {
  if (!membership.money) return membership.has_open_balance ? "hidden" : "none";
  if (membership.money.unpaid > 0) return "debt";
  if (membership.money.advance > 0) return "advance";
  return "none";
}

/**
 * What the closing leaves on the account - ONE sentence of the server («Останется долг 415 000 сум» / «Останется к оплате 125 000 сум до 25.11» / «Останется аванс 185 000 сум» / «Останется долг 125 000 сум: это единственная группа ученика»):
 * `effects.stays` of the debt, the sum «к оплате» and the advance, one per name.  The server said nothing - the screen says nothing (LESSONS 151).
 */
export function settleOutcomeLines(membership: LeaveMembership): string[] {
  const codes = settleKind(membership) === "advance" ? ["advance"] : ["debt", "due"];
  return (membership.effects?.stays ?? []).filter((item) => codes.includes(item.code) && item.text).map((item) => item.text.trim());
}

/** The sentence under the lines of the block: the outcome of the server; without money - «Расчётов нет — можно убирать»; a role without the right - that the settlements exist and the owner sees them. */
export function settleHeadline(membership: LeaveMembership): string {
  switch (settleKind(membership)) {
    case "debt":
    case "advance":
      return settleOutcomeLines(membership).join(" ");
    case "hidden":
      return "У ученика есть расчёты по оплате — их видит владелец";
    default:
      return "Расчётов нет — можно убирать";
  }
}

export const SETTLE_LABEL = {
  /** «Оставить долг» only when the whole unpaid sum is a debt after the action (the server's `debt_amount`); a sum «к оплате» that stays within its term is not named a debt. */
  keepDebt: "Оставить долг — оплатить можно и после ухода",
  keepUnpaid: "Оставить как есть — оплатить можно и после ухода",
  forgive: (amount: number) => `Простить ${formatMoney(amount)}`,
  keepAdvance: "Оставить на счёте",
  refund: (amount: number) => `Вернуть ${formatMoney(amount)}`,
} as const;

/** The label of «keep» for a sum that stays unpaid (the numbers are the server's: `debt_amount`, `due_amount`). */
export function keepUnpaidLabel(money: Pick<LeaveMoney, "debt_amount" | "due_amount">): string {
  return money.debt_amount > 0 && money.due_amount === 0 ? SETTLE_LABEL.keepDebt : SETTLE_LABEL.keepUnpaid;
}

/** The first problem of the choices (a reason for a forgiven debt, a method for a refund); null when the dialog may go on. */
export function validateSettle(preview: LeavePreview | null, choices: Record<string, SettleChoice>): string | null {
  for (const membership of preview?.memberships ?? []) {
    const choice = choices[membership.membership_id] ?? defaultSettleChoice();
    if (choice.action === "writeoff") {
      const reason = choice.reason.trim();
      if (reason.length < REASON_MIN) return `${membership.group_name}: укажите причину прощения долга (не короче ${REASON_MIN} символов)`;
      if (reason.length > REASON_MAX) return `${membership.group_name}: причина не длиннее ${REASON_MAX} символов`;
    }
    if (choice.action === "refund" && !choice.method) return `${membership.group_name}: выберите, как вернули деньги`;
  }
  return null;
}

/**
 * `settle[]` of the request (PAY-TAILS Б5.1): ONE item for every membership the person sees the money of, also «оставить» and a membership with nothing to settle - each with what was SHOWN
 * (`expected_unpaid`, `expected_advance`, the business day of the probe `expected_as_of`), so a payment that came in or a midnight that passed between the window and the button is caught (409 `BALANCE_CHANGED`,
 * «Сумма изменилась, откройте окно заново»).  A role without the right to money has no `money`: no item, the old behaviour - and no refusal of the check.
 */
export function buildSettle(preview: LeavePreview | null, choices: Record<string, SettleChoice>): SettleItem[] {
  const out: SettleItem[] = [];
  for (const membership of preview?.memberships ?? []) {
    if (!membership.money) continue;
    const choice = choices[membership.membership_id] ?? defaultSettleChoice();
    const seen = { membership_id: membership.membership_id, expected_unpaid: membership.money.unpaid, expected_advance: membership.money.advance, expected_as_of: preview?.as_of || null };
    // S-W W1: «Вернуть» is offered when the SERVER allows it (`allowed` has «refund», `leave_service.py:208`); the number it was shown is `refundable`, what the server compares (`leave_service.py:275`)
    if (choice.action === "refund" && membership.allowed.includes("refund")) {
      out.push({ ...seen, action: "refund", expected_refundable: membership.money.refundable, method: choice.method });
    } else if (choice.action === "writeoff" && membership.money.unpaid > 0) {
      out.push({ ...seen, action: "writeoff", reason: choice.reason.trim() });
    } else {
      out.push({ ...seen, action: "keep" });
    }
  }
  return out;
}

/** The refusal of the check of what was shown (409 `BALANCE_CHANGED`): the window closes, the server's words are said, the next opening reads the probe again. */
export const isShownChanged = (failure: Pick<LogicaError, "code">): boolean => failure.code === "BALANCE_CHANGED";


/** The toast after a student left a group (PAY-DUE 20.5): this line always, never an empty message. */
export const LEFT_GROUP_TEXT = "Ученик убран из группы";

/**
 * The lines under the toast of a leave: what the charge became (`recalc`) and happened to the other groups (`others`), what was settled («Возвращено …», «Прощено …») and the sentence of the server about the money that stays (`effects.stays`: the debt, the sum «к оплате», the advance) in ITS
 * words.  The server said nothing - no line is made up (LESSONS 151).
 */
export function leaveToastLines(answer: { settled?: SettledOut[] | null; effects?: unknown; recalc?: unknown; others?: unknown } | null | undefined, groupNames: Record<string, string> = {}): string[] {
  // PAY-TAILS Б2.4: «что было → что станет» in the past tense (`recalc`, the server's) and what happened to the other groups come first, then what was settled, then what stays
  const lines = [...resultMoneyLines(answer), ...settledLines(answer?.settled, groupNames)];
  const stays = effectsOfAnswer({ effects: answer?.effects })?.stays ?? [];
  for (const item of stays) {
    const text = typeof item.text === "string" ? item.text.trim() : "";
    if ((item.code === "debt" || item.code === "due" || item.code === "advance") && text && !lines.includes(text)) lines.push(text);
  }
  return lines;
}

/** «Возвращено 135 000 сум» / «Прощено 120 000 сум» — the toast lines after a settled leave. */
export function settledLines(settled: SettledOut[] | null | undefined, groupNames: Record<string, string> = {}): string[] {
  return arr<SettledOut>(settled)
    .filter((item) => item.action !== "keep" && item.amount > 0)
    .map((item) => {
      const where = groupNames[item.membership_id] ? ` (${groupNames[item.membership_id]})` : "";
      return item.action === "refund" ? `Возвращено ${formatMoney(item.amount)}${where}` : `Прощено ${formatMoney(item.amount)}${where}`;
    });
}


// ── A payment of a student who has left (S-5): at most the debt ────────────

/** The preview of a closed membership says so with this warning (`left_debt_only`). */
export function isLeftDebtOnly(preview: Pick<PaymentPreview, "warnings"> | null | undefined): boolean {
  return Boolean(preview?.warnings?.some((warning) => warning.code === "left_debt_only"));
}

/** «Ученик ушёл: можно оплатить только долг». */
export const LEFT_DEBT_ONLY_TEXT = "Ученик ушёл: можно оплатить только долг";

/**
 * Does the cap «не больше долга» bind this form?  A NEW payment of a student who has left - always; a CORRECTION - only when its sum or date differ from the corrected payment's: changing
 * the method alone accepts no money (Money-1 Г, Р-13: the server skips the check then, `_check_left_ceiling`).  An empty sum is a change.
 */
export function leftCapApplies(input: { kind: "create" | "replace"; original: { amount: number; paid_on: string } | null; amount: number | null; paidOn: string }): boolean {
  return input.kind !== "replace" || input.original === null || input.amount !== input.original.amount || input.paidOn !== input.original.paid_on;
}

/** The cap of a payment of a left student: the debt (0 = nothing to pay). */
export function leftPaymentProblem(amount: number | null, debt: number): string | null {
  if (debt <= 0) return "Ученик ушёл, долга нет: принимать нечего";
  if (amount !== null && amount > debt) return `Ученик ушёл: принять можно не больше долга ${formatMoney(debt)}`;
  return null;
}

/** A closed membership (or an archived student) that still owes: the card offers «Внести оплату долга». */
export function canPayLeftDebt(row: Pick<MembershipPaymentRow, "is_active" | "debt">, archived = false): boolean {
  return (!row.is_active || archived) && num(row.debt) > 0;
}

// ── Decision 4: price backdating and the impact window ─────────────────────

export interface PriceImpactItem {
  membership_id: string;
  student_name: string;
  debt_before: number;
  debt_after: number;
  advance_before: number;
  advance_after: number;
  paid_until_before: string | null;
  paid_until_after: string | null;
  has_money: boolean;
}

export interface PriceImpactMoney {
  memberships_with_new_debt: number;
  debt_delta: number;
  memberships_with_less_advance: number;
  advance_delta: number;
  days_lost_total: number;
  backdated: boolean;
  items: PriceImpactItem[];
  /** Money-1 B3: the students with an individual price, listed apart (the rest of the new fields are read by `normalizeWhatIf`). */
  override_students?: unknown[];
}

export function normalizePriceMoney(raw: Partial<PriceImpactMoney> | null | undefined): PriceImpactMoney | null {
  if (!raw) return null;
  return {
    memberships_with_new_debt: num(raw.memberships_with_new_debt),
    debt_delta: num(raw.debt_delta),
    memberships_with_less_advance: num(raw.memberships_with_less_advance),
    advance_delta: num(raw.advance_delta),
    days_lost_total: num(raw.days_lost_total),
    backdated: Boolean(raw.backdated),
    items: arr<PriceImpactItem>(raw.items).map((item) => ({
      membership_id: String(item.membership_id),
      student_name: String(item.student_name ?? ""),
      debt_before: num(item.debt_before),
      debt_after: num(item.debt_after),
      advance_before: num(item.advance_before),
      advance_after: num(item.advance_after),
      paid_until_before: item.paid_until_before ?? null,
      paid_until_after: item.paid_until_after ?? null,
      has_money: Boolean(item.has_money),
    })),
  };
}

/** The student whose number changes: «Каримов А.: долг 0 → 100 000 сум» / «аванс 200 000 сум, оплачено до 12.11 → 10.11». */
export function priceItemLine(item: PriceImpactItem): string {
  const parts: string[] = [];
  if (item.debt_after !== item.debt_before) parts.push(`долг ${formatMoney(item.debt_before)} → ${formatMoney(item.debt_after)}`);
  if (item.advance_after !== item.advance_before) parts.push(`аванс ${formatMoney(item.advance_before)} → ${formatMoney(item.advance_after)}`);
  if (item.paid_until_after !== item.paid_until_before && item.paid_until_after) {
    parts.push(`оплачено до ${item.paid_until_before ? `${formatDayMonthRu(item.paid_until_before)} → ` : ""}${formatDayMonthRu(item.paid_until_after)}`);
  }
  return `${item.student_name}: ${parts.join(", ") || "без изменений"}`;
}

/** Days an advance buys before and after: «было 12, станет 10» needs the dates, so the line speaks in the dates of «оплачено до». */
export function lostDaysOf(item: Pick<PriceImpactItem, "paid_until_before" | "paid_until_after">): number {
  if (!item.paid_until_before || !item.paid_until_after) return 0;
  return Math.max(0, daysBetween(item.paid_until_after, item.paid_until_before));
}

/**
 * The block «Что изменится» of the price dialogs: «С этого дня у 2 учеников появится долг: 140 000 сум.» · «У 1 ученика аванс купит
 * меньше дней: оплачено до сдвинется на 2 дня.» · «Изменится сохранённая зарплата: 2».
 */
export function priceMoneyLines(money: PriceImpactMoney | null | undefined, staleSheets = 0): string[] {
  const out: string[] = [];
  if (money) {
    if (money.memberships_with_new_debt > 0) {
      out.push(`С этого дня у ${money.memberships_with_new_debt} ${pluralRu(money.memberships_with_new_debt, "ученика", "учеников", "учеников")} появится долг: ${formatMoney(money.debt_delta)}.`);
    }
    if (money.memberships_with_less_advance > 0) {
      const days = money.days_lost_total;
      const who = `У ${money.memberships_with_less_advance} ${pluralRu(money.memberships_with_less_advance, "ученика", "учеников", "учеников")} аванс купит меньше дней`;
      out.push(days > 0 ? `${who}: «оплачено до» сдвинется на ${daysLabel(days)} назад.` : `${who}.`);
      if (money.advance_delta < 0) out.push(`Аванс уменьшится на ${formatMoney(-money.advance_delta)}.`);
    }
  }
  if (staleSheets > 0) out.push(`Изменится сохранённая зарплата: ${staleSheets}`);
  return out;
}

/** In place of «Уже внесённые оплаты не меняются никогда». */
export const PRICE_PAYMENTS_NOTE = "Внесённые оплаты не меняются, но долг и аванс пересчитываются — ниже, у кого.";

/** The red banner of 409 `PRICE_BACKDATE_WITH_PAYMENTS`: the server's sentence + who blocks (first 20). */
export function priceBlockedText(error: LogicaError): { message: string; students: string[] } {
  return { message: error.message, students: error.students.map((student) => student.student_name) };
}

/** «Индивидуальная цена закончилась. Сейчас — цена группы 600 000 сум.» for the returning student (F13). */
export function priceEndedText(groupAmount: number | null | undefined): string {
  return `Индивидуальная цена закончилась. Сейчас — цена группы${groupAmount ? ` ${formatMoney(groupAmount)}` : ""}.`;
}

// ── F12: the billing mode starts from the next period ──────────────────────

/** The hint under the billing-mode choice: the same words as the subtitle of the window (`REGIME_HINT_LINE` of regime-preview.ts: one rule, one text). */
export const REGIME_HINT = REGIME_HINT_LINE;

/** The keys of the payment settings that change the billing MODE (not the warnings or the start of the accounting). */
export const REGIME_KEYS = ["period_mode", "billing_anchor", "billing_day", "lessons_per_payment"] as const;

/** The part of a settings change that touches the mode; empty when the owner changed something else. */
export function regimeChanges(changes: Record<string, unknown>, keys: ReadonlyArray<string> = REGIME_KEYS): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of keys) if (key in changes) out[key] = changes[key];
  return out;
}

type RegimeFields = { period_mode: string; billing_anchor?: string | null; billing_day?: number; lessons_per_payment?: number };
type RegimeWay = "package" | "shared" | "personal";
const regimeWay = (s: RegimeFields): RegimeWay => (s.period_mode === "lessons" ? "package" : s.billing_anchor === "fixed_day" ? "shared" : "personal");

/**
 * What a version of the settings MEANS, like the server (`ledger_service.regime_key`): a package of N lessons, the shared month with its day, the personal month; a field that does not act in the way
 * (the day of a personal month or of a package, the size of a calendar way, the anchor of a package) is left out.
 */
export const regimeMeaning = (s: RegimeFields): string => {
  const way = regimeWay(s);
  return way === "package" ? `package:${s.lessons_per_payment}` : way === "shared" ? `shared:${s.billing_day}` : "personal";
};

/**
 * The part of the change of the form that changes the WAY by its meaning (the same decision as the server's `_regime_differs`); empty when the way is the same, so the section is saved without a window
 * (a leftover of a click through another card is not a change of the way).  What stays is only what acts in the way: the two ways differ - the fields of the change; two packages - their size; two shared months - their day.
 */
export function regimeChangesByMeaning(before: RegimeFields, after: RegimeFields, changes: Record<string, unknown>): Record<string, unknown> {
  if (regimeMeaning(before) === regimeMeaning(after)) return {};
  const way = regimeWay(before);
  if (way === regimeWay(after)) return regimeChanges(changes, way === "package" ? ["lessons_per_payment"] : ["billing_day"]);
  return regimeChanges(changes, ["period_mode", "billing_anchor", "billing_day", "lessons_per_payment"]);
}

/**
 * The ONE place that puts together what the section «Оплаты» sends: the body of «Сохранить» and the body of the dry run of the window are this very `body` (a window never calculates a change that is not saved).
 * The fields of the way (`period_mode`, `billing_anchor`, `billing_day`, `lessons_per_payment`) go in only when the way changes by its MEANING (`regimeChangesByMeaning`): a leftover of a click through
 * another card is not sent and does not open a window.  `termChanged`: the term of payment is among the changes (its notice goes out after the saving).
 */
export interface PaymentsSavePlan { body: Record<string, unknown>; regimeDiff: Record<string, unknown>; regimeChanged: boolean; termChanged: boolean }
export function paymentsSavePlan(loaded: PaymentSettings, form: PaymentSettings): PaymentsSavePlan {
  const diff = diffPaymentSettings(loaded, form, paymentsScopeKeys(paymentModelOf(form))) as Record<string, unknown>;
  const regimeDiff = regimeChangesByMeaning(loaded, form, diff);
  const body: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(diff)) if (!(REGIME_KEYS as ReadonlyArray<string>).includes(key)) body[key] = value;
  Object.assign(body, regimeDiff);
  return { body, regimeDiff, regimeChanged: Object.keys(regimeDiff).length > 0, termChanged: "pay_due_days" in body || "pay_due_lessons" in body };
}

/** The decision 3 sentence of «Настройки оплат» and of the payroll help. */
export const CANCELLED_LESSON_TEXT = "Отменённый центром урок не уменьшает оплату месяца, пока не включён перерасчёт (ниже); в пакетах он не списывается. Зарплата считается только за проведённые уроки; списанные центром дни оплачены для зарплаты.";

// ── Import: the opening balances of the template (columns F-H of the sheet «Ученики») ──────────

export const IMPORT_OPENING_COLUMNS_HINT = "На вкладке «Ученики» — необязательные колонки «Оплачено до (дата)», «Долг, сум», «Долг на дату»: оплата и долг на начало учёта.";

/** «С оплатой или долгом из файла: 12 учеников» in the review (the word «остаток» is not in the texts of the import window); "" when the file has none. */
export function importOpeningsReview(count: number | null | undefined): string {
  const n = Math.floor(Number(count) || 0);
  return n > 0 ? `С оплатой или долгом из файла: ${n} ${pluralRu(n, "ученик", "ученика", "учеников")}` : "";
}
