/**
 * «Моя зарплата» of a teacher, the LIST of months: the type of one line of `GET /auth/org/me/payroll/months`, its normalizer and the words of the list screen (TEACHER-PAYROLL step 1).
 *
 * The numbers are the OWNER's numbers (the server does not calculate a second time - LESSONS 104) and nothing about prices, students or debts is in the answer (LESSONS 95): this module does not know such
 * fields, so they cannot reach the screen.  A line says «N уроков · сумма» (`lessons_in_pay`, `total`) and, under it, the state in the server's words; a month with no sum says the server's `text` instead.
 * The profile of a month is `my-payroll-profile.ts`.
 */
import { pluralRu } from "./plural";
import { formatMoney, tidyMoneyText } from "./money-format";
import { monthTitle } from "./payroll";

/** The one vocabulary of the state of a month, the list and the profile (the server's `month_state`). */
export type MyMonthState = "going" | "ended_unsaved" | "saved" | "before_accounting";
export const MY_MONTH_STATES: ReadonlyArray<MyMonthState> = ["going", "ended_unsaved", "saved", "before_accounting"];

export interface MyMonth {
  /** YYYY-MM */
  month: string;
  /** «Ноябрь 2026» */
  title: string;
  state: MyMonthState;
  /** The month is not saved yet: the sum may change until the salary is saved. */
  preliminary: boolean;
  /** The lessons the teacher held. */
  lessonsHeld: number;
  /** The lessons with a sum in them; null: nothing is calculated for the month. */
  lessonsInPay: number | null;
  /** null: nothing to show (a month that is not saved, no rate yet, the centre did not account yet). */
  total: number | null;
  /** The words of the server: the state of the month, the balance of a saved one («Выплачено полностью», «К выплате …»), the reason there is no sum. */
  text: string;
}

export const MONTH_KEY = /^\d{4}-(0[1-9]|1[0-2])$/;

/** An integer of the answer; null for «no value» and for what is not a number. */
export const wholeOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : null;
};

/** The state of the answer: only the four words of the server; anything else makes the month not readable (the screen shows an error, never a made-up state). */
export const stateOf = (value: unknown): MyMonthState | null => (MY_MONTH_STATES.includes(value as MyMonthState) ? (value as MyMonthState) : null);

/** One month of the answer; null when it is not a month at all. */
export function normalizeMyMonth(raw: unknown): MyMonth | null {
  const item = raw as Record<string, unknown> | null | undefined;
  if (!item || typeof item !== "object" || typeof item.month !== "string" || !MONTH_KEY.test(item.month)) return null;
  const state = stateOf(item.state);
  if (!state) return null;
  return {
    month: item.month,
    title: monthTitle(item.month).replace(/\s*г\.$/, ""),
    state,
    preliminary: item.preliminary === true,
    lessonsHeld: Math.max(0, wholeOrNull(item.lessons_held) ?? 0),
    lessonsInPay: wholeOrNull(item.lessons_in_pay),
    total: wholeOrNull(item.total),
    text: tidyMoneyText(typeof item.text === "string" ? item.text.trim() : ""),
  };
}

/** The list of months, newest first (the server sorts; a month twice is kept once); an answer that is not a list is `null` - a failure, not «no months». */
export function normalizeMyMonths(raw: unknown): MyMonth[] | null {
  const items = (raw as { items?: unknown } | null | undefined)?.items;
  if (!Array.isArray(items)) return null;
  const seen = new Set<string>();
  const months: MyMonth[] = [];
  for (const entry of items) {
    const month = normalizeMyMonth(entry);
    if (!month || seen.has(month.month)) continue;
    seen.add(month.month);
    months.push(month);
  }
  return months.sort((a, b) => b.month.localeCompare(a.month));
}

/** The month of the address `?month=`: a valid month not later than the current one; no address (or a bad one) - null: the list. */
export function myMonthParam(value: string | null | undefined, today: string): string | null {
  return value && MONTH_KEY.test(value) && value <= today.slice(0, 7) ? value : null;
}

export const MY_PAYROLL_TITLE = "Моя зарплата";
export const MY_PAYROLL_EMPTY_TITLE = "Пока нет начислений";
export const MY_PAYROLL_EMPTY_HINT = "Они появятся после первого проведённого урока.";
export const MY_PAYROLL_PAST = "Прошлые месяцы";
export const MY_PAYROLL_NO_MONTH = "Этого месяца ещё нет";
export const MY_PAYROLL_LOAD_FAILED = "Не удалось загрузить зарплату";
/** The words of the server for a teacher while the centre has not chosen what it pays for (409 `PAYROLL_BASIS_REQUIRED`); the screen takes the answer's own message, this stands only when it is empty. */
export const NOT_CONFIGURED_TEXT = "Центр ещё не настроил расчёт зарплаты";
export const PRELIMINARY_CHIP = "Предварительно";
export const PRELIMINARY_NOW = "на сегодня";

/** «31 урок» */
export const lessonsText = (count: number): string => `${count} ${pluralRu(count, ["урок", "урока", "уроков"])}`;

/** The one line of a month in the list: «31 урок · 4 100 000 сум» - or the server's words when there is no sum. */
export function listLine(month: MyMonth): string {
  if (month.total === null) return month.text;
  return `${lessonsText(month.lessonsInPay ?? 0)} · ${formatMoney(month.total)}`;
}

/** The second line of a row: «Предварительно» for a month that is not saved, the server's words of a saved one (the balance of the payouts); nothing for a month with no sum (its words are the first line). */
export function listState(month: MyMonth): string {
  if (month.total === null) return "";
  if (month.preliminary) return PRELIMINARY_CHIP;
  return month.state === "saved" ? month.text : "";
}

/** The list has nothing to show: no lessons, no sum in any month (a month with no sum but with words - no rate, not saved - is not «nothing»: its words are the answer). */
export function isEmptyList(months: ReadonlyArray<MyMonth>): boolean {
  return months.every((month) => month.total === 0 && month.lessonsHeld === 0 && (month.lessonsInPay ?? 0) === 0);
}
