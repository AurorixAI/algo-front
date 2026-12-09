/**
 * LEDGER-FREEZE В (screens, Э1 / Э2): a NEW weekly lesson added in the middle of a running month of the students.  The server counts it (the block `newLessons` of the probe / the answer of the add, the card of the queue
 * of decisions, the answer of «Решить») and says it in its own words; the screen shows those words and the two choices (to the students: free / paid; to the teacher's pay: include / do not include) - it composes no sentence
 * about money and adds no sums (LESSONS 143, 151).  A field the server does not send yet (part Д of the spec) is simply not shown.  Pure: no React.
 */

export type StudentsChoice = "free" | "paid";
export type PayrollChoice = "include" | "none";
export interface SeriesChoice { students: StudentsChoice; payroll: PayrollChoice }

/** The choice a block preselects for the owner (`studentsDefault` / `payrollDefault` of the server; the safe values when it says nothing). */
export const SAFE_SERIES_CHOICE: SeriesChoice = { students: "free", payroll: "none" };

/** The block of the probe / the answer of «Добавить в расписание» (`newLessons`); null: no student of the group is touched. */
export interface NewLessonsBlock {
  dates: string[];
  /** The server's words for the dates: «ср 18.11, ср 25.11» / «ср 18.11 и ещё 3». */
  datesText: string;
  students: number;
  /** false: the role does not hold the money - it sees the block without sums and cannot choose. */
  canDecide: boolean;
  unitPrice: number | null;
  pricePerStudent: boolean;
  studentsDefault: StudentsChoice;
  payrollDefault: PayrollChoice;
  /** Pack 6 (T1): ONE headline of the block for any method of the centre («Этим ученикам месяц уже начислен — новые уроки в него не вошли»); null while the server does not send it. */
  headline: string | null;
  /** Pack 6 (T1): the line of THIS weekday under the headline («ср 18.11, ср 25.11 — 6 учеников» / «6 учеников — даты у них разные»); null while the server does not send it. */
  dayLine: string | null;
  /** Part Д п.5: false - the dates differ between the students (a common month, a pause): the list of dates is not shown. */
  sameDates: boolean | null;
  /** The server's line of the calculation for «Платно» («2 урока × 100 000 = 200 000 сум с ученика»); only for a role with the money; null while the server does not send it. */
  calcText: string | null;
  /** Pack 6 (T1): the same line with the weekday in front («ср: 2 урока × 100 000 = 200 000 сум с ученика») - printed when the window has several weekdays; only for a role with the money. */
  calcTextDay: string | null;
  /** Part Д п.16: the label of the tile «Платно» («Платно — 100 000 за урок»); null: no field (an older server / a role without the money) - the tile says «Платно». */
  paidLabel: string | null;
}

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

export function newLessonsOf(value: unknown): NewLessonsBlock | null {
  const raw = value as Record<string, unknown> | null | undefined;
  if (!raw || typeof raw !== "object") return null;
  const students = Number(raw.students);
  if (!Number.isFinite(students) || students <= 0) return null;
  const dates = Array.isArray(raw.dates) ? raw.dates.filter((item): item is string => typeof item === "string") : [];
  return {
    dates,
    datesText: text(raw.datesText),
    students,
    canDecide: raw.canDecide === true,
    unitPrice: typeof raw.unitPrice === "number" && Number.isFinite(raw.unitPrice) ? raw.unitPrice : null,
    pricePerStudent: raw.pricePerStudent === true,
    studentsDefault: raw.studentsDefault === "paid" ? "paid" : "free",
    payrollDefault: raw.payrollDefault === "include" ? "include" : "none",
    headline: text(raw.headline) || null,
    dayLine: text(raw.dayLine) || null,
    sameDates: typeof raw.sameDates === "boolean" ? raw.sameDates : null,
    calcText: text(raw.calcText) || null,
    calcTextDay: text(raw.calcTextDay) || null,
    paidLabel: text(raw.paidLabel) || null,
  };
}

/** The block of the answer of a probe / a write of a lesson (`newLessons`), null when the answer has none. */
export function newLessonsOfAnswer(answer: unknown): NewLessonsBlock | null {
  return newLessonsOf((answer as { newLessons?: unknown } | null | undefined)?.newLessons);
}

// ── the words of the two choices (the tiles); the sentence of the server about a decision is `text` of its answer ──
export const STUDENTS_CHOICE_LABEL = "Ученикам";
export const PAYROLL_CHOICE_LABEL = "Зарплата за урок";
export const STUDENTS_OPTIONS = [{ value: "free", label: "Бесплатно" }, { value: "paid", label: "Платно" }] as const;
/** The tiles of «Ученикам»: «Платно» carries the label of the server (`paidLabel`, «Платно — 100 000 за урок»); without it - the plain word. */
export function studentsOptions(paidLabel: string | null | undefined): ReadonlyArray<{ value: StudentsChoice; label: string }> {
  return [{ value: "free", label: "Бесплатно" }, { value: "paid", label: paidLabel?.trim() || "Платно" }];
}
export const PAYROLL_OPTIONS = [{ value: "none", label: "Не включать в зарплату" }, { value: "include", label: "Включить в зарплату" }] as const;
/** The role without the money right: ONE quiet line, no tiles (the same sentence as the one of the additional lessons of a teacher). */
export const SERIES_OWNER_DECIDES_NOTE = "Оплату этих уроков решит владелец или администратор с доступом к деньгам";

/** «ученикам бесплатно, зарплата: не включать»: what a chosen pair says, for the sentence about the days that were saved (the words of the tiles, no sums). */
export function choiceWords(choice: SeriesChoice): string {
  return `ученикам ${choice.students === "paid" ? "платно" : "бесплатно"}, в зарплату ${choice.payroll === "include" ? "включить" : "не включать"}`;
}

/** The body part of a SAVE of a weekly lesson: the pair of the person (only when the role can decide). */
export function decisionBody(choice: SeriesChoice | null): { studentsDecision?: StudentsChoice; payrollDecision?: PayrollChoice } {
  return choice ? { studentsDecision: choice.students, payrollDecision: choice.payroll } : {};
}
