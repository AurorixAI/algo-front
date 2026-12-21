/**
 * N13 P3 - «Зарплата преподавателей» (owner only): types of the payroll API and the pure helpers of its
 * screens.  No React and no network, so node:test can load this file.
 *
 * The server is the authority for every sum.  The types below are the shapes of auth-service
 * (`payroll_schemas.py`); the helpers (1) validate what the owner types (the rate of a teacher, in «Сотрудники») and
 * (2) preview a line whose «начислить» the owner has changed and not yet saved - with the backend's formula: `fee x p / 100`
 * per lesson divided by that lesson's divisor, summed, rounded once half up to a whole sum.
 * UX-2: a sheet has no price and no rate to edit - the price is set in «Цены групп», the rate in «Сотрудники».
 */
import { formatMoney, pluralRu } from "./payments";
import { monthLabel } from "./ru-calendar";
import { formatSignedMoney } from "./money-format";
import { EXCUSE_REVIEW_LABEL } from "./attendance-marks";
import {
  capitalizeFirst,
  formatDayMonthRu,
  formatIsoDateLabel,
  formatUtcNaiveAsBusinessDate,
  formatUtcNaiveAsBusinessDateTime,
  monthYearLabelRu,
  shiftMonthKey,
  utcNaiveToBusinessIsoDate,
} from "./business-time";
import { groupPriceHref, pricesBaseOf, type PriceSource } from "./group-price";
import type { PluralForms } from "./plural";
import type { DivisorRow, PayoutState } from "./payroll-logica";
import { CHIP_TONE_CLASS, type ChipTone } from "./chip-tone";
import { isHeld, type PayBasis } from "./payroll-basis";

// ── Lesson types ────────────────────────────────────────────────────────────

export type LessonType = "group" | "mini_group" | "pair" | "individual";

/** In the order of the forms: «Группа · Мини-группа · Парный · Индивидуально». */
export const LESSON_TYPES: Array<{ key: LessonType; label: string }> = [
  { key: "group", label: "Группа" },
  { key: "mini_group", label: "Мини-группа" },
  { key: "pair", label: "Парный" },
  { key: "individual", label: "Индивидуально" },
];

export const DEFAULT_LESSON_TYPE: LessonType = "group";

export function isLessonType(value: unknown): value is LessonType {
  return LESSON_TYPES.some((type) => type.key === value);
}

/** A group the server sends without a type (an older answer, an old group) is a plain «Группа». */
export function normalizeLessonType(value: unknown): LessonType {
  return isLessonType(value) ? value : DEFAULT_LESSON_TYPE;
}

export function lessonTypeLabel(value: unknown): string {
  const key = normalizeLessonType(value);
  return LESSON_TYPES.find((type) => type.key === key)?.label ?? "Группа";
}

function lessonTypeOrder(value: LessonType): number {
  return LESSON_TYPES.findIndex((type) => type.key === value);
}

// ── Percent ─────────────────────────────────────────────────────────────────

export const PERCENT_REQUIRED_TEXT = "Укажите процент";
export const PERCENT_FORMAT_TEXT = "Введите число от 0 до 100, не больше двух знаков после запятой";
export const PERCENT_MAX_TEXT = "Процент не может быть больше 100";

export interface PercentParse {
  /** Canonical decimal string for the server («50», «33.5», «33.33»), null when invalid. */
  value: string | null;
  /** The percent in hundredths of a percent (33.5 % -> 3350), null when invalid. */
  hundredths: number | null;
  error: string | null;
}

/**
 * What the owner typed into a percent field.  A comma is a decimal separator as well as a dot; spaces and a
 * trailing «%» are ignored; 0…100, up to two decimals.  Empty is an error (the percent is required).
 */
export function parsePercent(text: string | number | null | undefined): PercentParse {
  const bad = (error: string): PercentParse => ({ value: null, hundredths: null, error });
  const raw = String(text ?? "").replace(/\s+/g, "").replace(/%$/, "").replace(",", ".");
  if (raw === "") return bad(PERCENT_REQUIRED_TEXT);
  const match = /^(\d*)(?:\.(\d*))?$/.exec(raw);
  if (!match || (match[1] === "" && (match[2] ?? "") === "")) return bad(PERCENT_FORMAT_TEXT);
  const whole = match[1].replace(/^0+(?=\d)/, "");
  const fraction = match[2] ?? "";
  if (fraction.length > 2) return bad(PERCENT_FORMAT_TEXT);
  if (whole.length > 3) return bad(PERCENT_MAX_TEXT);
  const hundredths = Number(whole || "0") * 100 + Number(fraction.padEnd(2, "0") || "0");
  if (hundredths > 10000) return bad(PERCENT_MAX_TEXT);
  return { value: formatPercentCanonical(hundredths), hundredths, error: null };
}

function formatPercentCanonical(hundredths: number): string {
  const whole = Math.floor(hundredths / 100);
  const fraction = String(hundredths % 100).padStart(2, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

/** «33.5» / 33.5 / «50.00» -> «33,5» / «50»: the Russian look of a percent without the sign. */
export function percentInputText(value: string | number | null | undefined): string {
  const hundredths = serverPercentHundredths(value);
  return hundredths === null ? "" : formatPercentCanonical(hundredths).replace(".", ",");
}

/** «50 %», «33,5 %» with a non-breaking space; «—» when there is no percent. */
export function percentLabel(value: string | number | null | undefined): string {
  const text = percentInputText(value);
  return text ? `${text} %` : "—";
}

/** A percent the server sent (a string decimal or a number) in hundredths; null when it is not a number. */
export function serverPercentHundredths(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(String(value).replace(",", "."));
  if (!Number.isFinite(number) || number < 0 || number > 100) return null;
  return Math.round(number * 100);
}

/**
 * Keeps a percent field to what can be a percent while typing: digits and one separator, at most two
 * decimals, at most three digits before it.  The range is checked by `parsePercent`, not here.
 */
export function sanitizePercentTyping(text: string): string {
  let separatorSeen = false;
  let wholeDigits = 0;
  let fractionDigits = 0;
  let out = "";
  for (const char of text) {
    if (char >= "0" && char <= "9") {
      if (separatorSeen) {
        if (fractionDigits >= 2) continue;
        fractionDigits += 1;
      } else {
        if (wholeDigits >= 3) continue;
        wholeDigits += 1;
      }
      out += char;
    } else if ((char === "," || char === ".") && !separatorSeen) {
      separatorSeen = true;
      out += char;
    }
  }
  return out;
}

// ── Divisor (the center's setting) ──────────────────────────────────────────

export const DEFAULT_DIVISOR = 12;
export const DIVISOR_RANGE = { min: 1, max: 31 } as const;

/** The divisor field: a whole number 1…31. */
export function parseDivisor(text: string | number | null | undefined): { value: number | null; error: string | null } {
  const raw = String(text ?? "").trim();
  const error = `Введите целое число от ${DIVISOR_RANGE.min} до ${DIVISOR_RANGE.max}`;
  if (!/^\d{1,3}$/.test(raw)) return { value: null, error };
  const value = Number(raw);
  if (value < DIVISOR_RANGE.min || value > DIVISOR_RANGE.max) return { value: null, error };
  return { value, error: null };
}

export const PAYROLL_PACKAGE_TEXT = "Для оплаты пакетом уроков делитель — размер пакета, который покрывает урок: преподаватель получает свой процент от цены одного урока пакета.";

/** `label`: what the price is called in the centre («Цена в месяц» / «Цена пакета»). */
export function payrollFormulaText(divisor: number, label: string = "Цена в месяц"): string {
  return `${label} × % ÷ ${divisor} × засчитанные уроки`;
}

// ── Month ───────────────────────────────────────────────────────────────────

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;
const FIRST_MONTH_YEAR = 2000;

export function isMonthParam(value: string | null | undefined): value is string {
  const match = MONTH_PATTERN.exec(value ?? "");
  return Boolean(match) && Number(match![1]) >= FIRST_MONTH_YEAR;
}

/** «2026-10» of «2026-10-15» (a business-calendar day). */
export function monthOfDate(isoDate: string): string {
  return isoDate.slice(0, 7);
}

/** The month before the one `today` (YYYY-MM-DD, business calendar) is in: the default of the page. */
export function previousMonth(today: string): string {
  return shiftMonthKey(monthOfDate(today), -1);
}

/**
 * `?month=` of the page.  Anything but a real month from 2000 up to the current one (a future month has no
 * lessons) opens the previous month.
 */
export function parseMonthParam(value: string | null | undefined, today: string): string {
  const current = monthOfDate(today);
  return isMonthParam(value) && value <= current ? value : previousMonth(today);
}

/** «Сентябрь 2026 г.» */
export function monthTitle(month: string): string {
  return isMonthParam(month) ? capitalizeFirst(monthYearLabelRu(month)) : month;
}

/** The heading of a month as the screens of the teacher and the window of remarks say it: «Ноябрь 2026» - `monthTitle` without the closing «г.» (the ONE place that cuts it). */
export function monthHeading(month: string): string {
  return monthTitle(month).replace(/\s*г\.$/, "");
}

/** The line under the page title (UX pack, lead F3): «Ноябрь 2026 · 3 преподавателя» - the month and who is in the list; the month alone while the list is not loaded. */
export function monthSubtitle(month: string, teachers: number | null): string {
  // re-audit Н8: the month stands in the switcher next to it - the subtitle says only how many teachers
  if (teachers === null) return isMonthParam(month) ? `${monthNameRu(month)} ${month.slice(0, 4)}` : month;
  return `${teachers} ${pluralRu(teachers, ["преподаватель", "преподавателя", "преподавателей"])}`;
}

/** «Октябрь»: the name of the month alone, in the nominative (the start of a sentence). */
export function monthNameRu(month: string): string {
  return isMonthParam(month) ? capitalizeFirst(formatIsoDateLabel(`${month}-01`, { month: "long" })) : month;
}

/** The one calm line over the table of an open month: «Октябрь ещё идёт — суммы предварительные»; null for a closed one. */
export function monthStatusText(month: string, open: boolean): string | null {
  return open ? `${monthNameRu(month)} ещё идёт — суммы предварительные` : null;
}

/** The tail of the subtitle of a sheet of an unfinished month: «месяц ещё идёт, расчёт предварительный»; null for a closed one. */
export function sheetMonthNote(open: boolean): string | null {
  return open ? "месяц ещё идёт, расчёт предварительный" : null;
}

/** The month has not ended yet (it is the current one or later): the sheet is a preview. */
export function isOpenMonth(month: string, today: string): boolean {
  return month >= monthOfDate(today);
}

export function canGoToNextMonth(month: string, today: string): boolean {
  return shiftMonthKey(month, 1) <= monthOfDate(today);
}

// ── API shapes (auth-service: payroll_schemas.py) ───────────────────────────

/**
 * #154: `undecided` - the lesson is an additional one the teacher asked to be paid for and nobody has decided yet: not in the
 * sum, its own tone; `no_pay` - the decision (or the owner's choice at the creation) is «без оплаты»: 0.  The server decides what is in the sum
 * (`counted` and `excused_pending` only): the front recalculates nothing.
 */
export type MarkState = "counted" | "excused_confirmed" | "excused_pending" | "not_in_group" | "unpaid" | "undecided" | "no_pay";

export interface PayrollMark {
  date: string;
  lesson_id: string;
  /** 1 counted, 0 not counted (a confirmed excuse), null: the student is not in the group yet. */
  mark: 1 | 0 | null;
  state: MarkState;
  /** D of the lesson when it can be in the sum (counted, pending, unpaid); null otherwise. */
  divisor: number | null;
  /**
   * #105: the price of the student ON THE DAY of this lesson (only a lesson that carries money, and only on a sheet
   * calculated after #105; absent on an older one - the line's `source_fee` stands for it).  null: no price that day.
   */
  price?: number | null;
  price_source?: PriceSource | null;
  /** LOGIC-A: what covered the lesson: money, a forgiven debt (the teacher is paid as for a paid one), a day before the start of the accounting, nothing. */
  cover?: "money" | "writeoff" | "before_start" | "unpaid" | null;
  /** ALGO-64 (group mode): `price` is the price of the group; what the student pays when that is another number, and the group has no price that day. */
  student_price?: number | null;
  group_missing?: boolean;
}

export interface PayrollLineWarning {
  code: string;
  message: string;
}

/** The price from this `date` (the first lesson day with it); `amount` null: no price was set. */
export interface PayrollPriceStep {
  date: string;
  amount: number | null;
}

export interface PayrollLine {
  /** LOGIC-A F14: `<membership>` for an ordinary line, `<membership>:<type>` when the type of the group changed inside the month. */
  line_key?: string;
  /** LOGIC-A: lessons of the line covered by a forgiven debt (already in the amount). */
  written_off?: number;
  membership_id: string;
  student_id: string;
  student_name: string;
  display_id: string | null;
  group_id: string;
  group_name: string;
  lesson_type: LessonType;
  lesson_time: string | null;
  /**
   * The price of the line on this sheet: the effective price on the last lesson that carries money (`source_fee` is the
   * same before the owner's overwrite) or the owner's overwrite, which replaces the price of EVERY lesson. null: not set.
   */
  monthly_fee: number | null;
  source_fee: number | null;
  /** Only a sheet saved before UX-2 can carry a price the owner overwrote by hand; a new calculation never does. */
  fee_overridden?: boolean;
  /** #105: where the price comes from: the group, the individual price of the student, or nowhere. Absent on an older sheet. */
  price_source?: PriceSource | null;
  /** ALGO-64 (С4): in the mode «от цены группы» the quiet line under the price - what the student pays («ученик платит 360 000» / «учится бесплатно»), the server's words; absent for a student with no own price and in the other mode. */
  price_student_text?: string | null;
  /** ALGO-64: the group has no price - the price of the student is the base (the words of it are in `price_student_text`). */
  group_price_missing?: boolean;
  /** #105: the price changed inside the month; `price_steps` lists the first lesson day of every price. */
  price_changed?: boolean;
  price_steps?: PayrollPriceStep[];
  /** #105: lessons of the line that have no price; unpaid lessons that cost something (null/absent on an older sheet). */
  no_price_lessons?: number | null;
  unpaid_due?: number | null;
  /** Canonical decimal string («50», «33.5»); null: no percent was given. */
  percent: string | null;
  /** One D for the whole line; null when lessons with different D are in it (every mark has its own). */
  divisor: number | null;
  marks: PayrollMark[];
  /** Paid counted lessons, a pending excuse included; the unpaid ones are `unpaid`. */
  counted: number;
  unpaid: number;
  pending_excused: number;
  /** #154: cells «не решено» (not in the sum) and «без оплаты» of the line; absent on a sheet saved earlier. */
  undecided?: number;
  no_pay?: number;
  include_unpaid: boolean;
  amount: number;
  warnings: PayrollLineWarning[];
}

export interface PayrollBlockDate {
  date: string;
  lesson_id: string;
}

export interface PayrollGroupBlock {
  /** LOGIC-A F14: `<group>` (one type in the month) or `<group>:<type>` (the group changed its type: a block per type). */
  block_key?: string;
  group_id: string;
  group_name: string;
  lesson_type: LessonType;
  lesson_time: string | null;
  percent: string | null;
  /** The date columns of the block, in order. */
  dates: PayrollBlockDate[];
  line_count: number;
  counted: number;
  unpaid: number;
  total_amount: number;
}

/** Money-1 I-4: ONE unfinished lesson of the month (`kind`: `missed` - nobody marked it, `in_progress` - started and not finished). */
export interface OpenLessonItem {
  lessonDate: string;
  groupId: string;
  /** R3 #26: the name of the group (the list of the warning and of the question is readable without a second request). */
  groupName?: string | null;
  lessonId: string;
  kind: string;
  /** Server a324010: the teacher of the lesson - «Открыть журнал» starts «Кто провёл» with him. */
  teacherId?: string | null;
}

/**
 * The counters behind the warnings of a sheet.  `open_lessons` is null when it was not looked up - and, in a calculation not saved yet, when the check FAILED
 * (Money-1 A6, П7: the screen says «не удалось проверить», never «0»).  `open_lesson_items`: which lessons they are (the list the owner is warned with before the month is closed).
 */
export interface PayrollSheetWarnings {
  open_lessons: number | null;
  open_lesson_items?: OpenLessonItem[];
  /** LESSON-RULES С8: cancellations of the teacher's lessons of the month that WAIT for the owner (they hold the closing of the month); absent on an older answer. */
  unconfirmed_cancellations?: number;
  unconfirmed_items?: UnconfirmedCancellationItem[];
  pending_excused: number;
  no_fee: number;
  unpaid: number;
  /** Students with lessons nobody paid for (absent on an older answer: the visits are then said alone). */
  unpaid_students?: number;
}

export interface PayrollSheet {
  /** ALGO-64: the price the percent of THIS sheet is taken from (`student` | `group`; absent on an older server = `student`).  The server's words of it stand in the head of the sheet (`pay_basis_words`: «… · процент от цены группы»). */
  price_base?: "student" | "group";
  /** ALGO-64 (С4): the hint of the header of the price column for the mode of the sheet, the server's words; absent - the static hint of the screen. */
  price_header_hint?: string | null;
  /** B1: the basis of THIS month (`paid`: за оплаченные уроки, `held`: за все проведённые уроки) and its words, both the server's and always there; a sheet keeps the basis it was saved with. `payout.basis` is another thing. */
  pay_basis: PayBasis;
  pay_basis_words: string;
  /** ALGO-64: the header of the month in one piece, the server's words (`price_base_words` is its second half); absent while the price is the student's. */
  pay_header_words?: string | null;
  price_base_words?: string | null;
  /** null: a preview, nothing is written. */
  id: string | null;
  saved: boolean;
  /** YYYY-MM */
  month: string;
  period_start: string;
  period_end: string;
  month_open: boolean;
  teacher_id: string;
  teacher_name: string | null;
  /** Money-1 Н7: the parts of the name next to the ready one (`lib/person-name.ts`). */
  teacher_first_name?: string | null;
  teacher_last_name?: string | null;
  revision: number | null;
  /** Percent by lesson type. */
  percents: Record<string, string>;
  divisor_default: number;
  lines: PayrollLine[];
  groups: PayrollGroupBlock[];
  total_amount: number;
  counted_total: number;
  unpaid_total: number;
  pending_excused_total: number;
  /** #154: cells «не решено» on the sheet (not in the sum); absent on a sheet saved earlier. */
  undecided_total?: number;
  warnings: PayrollSheetWarnings;
  /** LOGIC-A: lessons covered by a forgiven debt («из них списано центром»). */
  written_off_total?: number;
  /** LOGIC-A decision 6: the payouts of this sheet and what is left to pay; null while the sheet is a preview. */
  payout?: PayoutState | null;
  source_fingerprint: string;
  /** A saved sheet: the data changed after it was saved. null for a preview. */
  stale: boolean | null;
  note: string | null;
  created_by_name: string | null;
  created_at: string | null;
  updated_by_name: string | null;
  updated_at: string | null;
}

/**
 * ALGO-64: the words of the head of a month - what it is paid for; in the mode «от цены группы» the server's whole head (`pay_header_words`: «… · процент от цены группы»), in the mode «от цены ученика» (the one that stands by
 * default) the head stays as it always was (`pay_basis_words`): the default mode is not said twice.  The screen joins nothing.
 */
export function headerWords(month: { price_base?: string | null; pay_basis_words?: string | null; pay_header_words?: string | null }): string {
  return month.price_base === "group" && month.pay_header_words?.trim() ? month.pay_header_words.trim() : (month.pay_basis_words ?? "");
}

export interface PayrollCalculateResponse {
  pay_basis: PayBasis;
  pay_basis_words: string;
  /** ALGO-64: the header of the month in one piece («за все проведённые уроки · процент от цены группы»); absent while the price is the student's. */
  pay_header_words?: string | null;
  month: string;
  month_open: boolean;
  sheets: PayrollSheet[];
}

export interface PayrollTypeSuggestion {
  lesson_type: LessonType;
  /** Groups of this kind the teacher taught in the month. */
  groups: number;
}

export interface PayrollMonthSheetRef {
  id: string;
  revision: number;
  total_amount: number;
  /** The data (attendance, payments, prices, the rate of the month) changed after the sheet was saved. */
  stale: boolean;
  updated_at: string | null;
}

/** Counts, shown only when above 0. */
export interface PayrollMonthWarnings {
  /** null: the check of the unfinished lessons failed (`open_lessons_unknown`) - «не удалось проверить», never 0. */
  open_lessons: number | null;
  open_lessons_unknown?: boolean;
  open_lesson_items?: OpenLessonItem[];
  /** LESSON-RULES С8: see `PayrollSheetWarnings`. */
  unconfirmed_cancellations?: number;
  unconfirmed_items?: UnconfirmedCancellationItem[];
  pending_excused: number;
  no_fee: number;
  unpaid: number;
  unpaid_students?: number;
}

/** One waiting cancellation of a month (`{lessonDate, groupId, groupName, lessonId, teacherId, ageDays}`): the list of the refusal 409 `UNCONFIRMED_CANCELLATIONS` and of the warning. */
export interface UnconfirmedCancellationItem {
  lessonDate: string;
  groupId: string;
  groupName: string;
  lessonId: string;
  teacherId: string;
  ageDays: number;
}

export interface PayrollMonthTeacher {
  teacher_id: string;
  teacher_name: string | null;
  teacher_first_name?: string | null;
  teacher_last_name?: string | null;
  /** Completed lessons the teacher held in the month. */
  lessons_count: number;
  lesson_types: PayrollTypeSuggestion[];
  /** UX-2: the rate in force in this month by type («50»); a type with none is in `missing_rates`. */
  rates: Record<string, string>;
  missing_rates: LessonType[];
  sheet: PayrollMonthSheetRef | null;
  warnings: PayrollMonthWarnings;
  /** #154: held additional lessons of the month that wait for the decision «Оплатить / Не оплачивать» (lessons, not cells). */
  undecided_lessons?: number;
  /** LOGIC-A decision 6: the payout state of the saved sheet; null without a sheet. */
  payout?: PayoutState | null;
  /** Money-1 V7: no lessons and no sheet in the month, but an ADVANCE of the earlier months (`carry_in`, сум) is carried on. */
  advance_only?: boolean;
  carry_in?: number;
  /** false: the teacher was removed from the centre. */
  member_active?: boolean;
  /** TEACHER-PAYROLL step 2: the author of an open remark of the month with NO lesson and NO sheet in it - a row without sums (like `advance_only`), only the remarks.  It is not a payroll row: not calculated, not counted. */
  remark_only?: boolean;
  /** Step 2: how many open remarks of the teacher this month holds (the quiet counter of the row). */
  open_remarks?: number;
}

export interface PayrollMonthOverview {
  /** B1: the basis of this month (the server's words in `pay_basis_words`); the screen never reads it from the settings. */
  pay_basis: PayBasis;
  pay_basis_words: string;
  /** ALGO-64: see `PayrollCalculateResponse`. */
  pay_header_words?: string | null;
  price_base?: "student" | "group";
  month: string;
  period_start: string;
  period_end: string;
  month_open: boolean;
  divisor: number;
  teachers: PayrollMonthTeacher[];
  /** Completed lessons nobody is paid for: their teacher snapshot is empty. */
  lessons_without_teacher: number;
}

export interface PayrollRevision {
  revision: number;
  total_amount: number;
  percents: Record<string, string>;
  line_count: number;
  changed_by: string | null;
  changed_by_name: string | null;
  changed_at: string | null;
  change_note: string | null;
}

export interface PayrollDiffBrief {
  monthly_fee: number | null;
  percent: string | null;
  counted: number;
  unpaid: number;
  pending_excused: number;
  amount: number;
}

export interface PayrollDiffLine {
  line_key?: string;
  membership_id: string;
  student_name: string | null;
  group_name: string | null;
  status: "changed" | "added" | "removed";
  /** What differs, in words: «засчитано», «оплата», «начислено», «отметки»… */
  changes: string[];
  saved: PayrollDiffBrief | null;
  fresh: PayrollDiffBrief | null;
  delta_amount: number;
}

export interface PayrollDiff {
  sheet_id: string;
  revision: number;
  stale: boolean;
  /** The fingerprint of the current data the diff was computed from (what «Пересчитать» should expect), when the server sends it. */
  source_fingerprint?: string;
  saved_total: number;
  fresh_total: number;
  delta_amount: number;
  /** In words, what moved besides the lines: «ставка 50% → 45%», «цена из «Цен групп» вместо ручной 450 000». */
  reasons?: string[];
  /** A rate of the month that moved: `fresh_percent` null = the rate is gone. */
  rate_changes?: Array<{ lesson_type: LessonType; saved_percent: string | null; fresh_percent: string | null; message: string }>;
  lines: PayrollDiffLine[];
}

/** What moved besides the lines, in words, once each: the server's `reasons`, then the messages of the rate changes. */
export function diffReasons(diff: Pick<PayrollDiff, "reasons" | "rate_changes">): string[] {
  const out: string[] = [];
  for (const text of [...(diff.reasons ?? []), ...(diff.rate_changes ?? []).map((change) => change.message)]) {
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

/** `include_unpaid`: «начислить».  The price is not sent any more: the server rejects `monthly_fee` (UX-2). */
export interface PayrollLineOverride {
  membership_id: string;
  /** LOGIC-A m12: the sheet line the tick belongs to (`<membership>:<type>` for a split line); without it the tick is for every line of the student. */
  line_key?: string;
  include_unpaid?: boolean;
}

/** The rates are the server's (set in «Сотрудники»): nothing but the teachers to calculate is sent. */
export interface PayrollCalculateBody {
  teacher_ids?: string[];
}

export interface PayrollSaveBody {
  month: string;
  teacher_id: string;
  line_overrides?: PayrollLineOverride[];
  note?: string;
  /** Required, and must be the current one, when the teacher already has a sheet for the month; absent otherwise. */
  revision?: number;
  /** `source_fingerprint` of the preview the owner looked at: if the data moved since, nothing is saved (409 SHEET_DATA_CHANGED). */
  expected_fingerprint?: string;
  /** R3 #21: `false` - a month that is over with an unfinished lesson of the teacher answers 409 `OPEN_LESSONS_CONFIRM_REQUIRED` (the lessons) instead of saving; `true` - the owner said «сохранить всё равно». */
  confirm_open_lessons?: boolean;
}

export interface PayrollPatchBody {
  revision: number;
  line_overrides?: PayrollLineOverride[];
  recalculate?: boolean;
  /** With `recalculate`: the `source_fingerprint` of the data the owner looked at (409 SHEET_DATA_CHANGED when it moved). */
  expected_fingerprint?: string;
  note?: string;
  /** R3 m3 (I-4): the same field and the same question as the first save: `false` -> 409 `OPEN_LESSONS_CONFIRM_REQUIRED` about the NEW unresolved lessons; `true` - the owner said «сохранить всё равно». */
  confirm_open_lessons?: boolean;
}

/** The name of a teacher the server could not name. */
export function teacherLabel(name: string | null | undefined): string {
  return name?.trim() || "Преподаватель";
}

/** The settings of the center: `PUT` takes only `divisor`. */
export interface PayrollSettings {
  divisor: number;
  /** LOGIC-A F7: the month (`YYYY-MM`) the current divisor started in, and every divisor ever set (oldest first). */
  valid_from?: string | null;
  history?: DivisorRow[];
  updated_by?: string | null;
  updated_at?: string | null;
  /** Money-1 A3: only the answer of a change of the divisor - the saved sheets from `valid_from` that now differ from what was saved (`lib/money-effects.ts`). */
  money_effects?: unknown;
}

export const DEFAULT_PAYROLL_SETTINGS: PayrollSettings = { divisor: DEFAULT_DIVISOR };

// ── Mark cells (the table of the partner) ───────────────────────────────────

export type MarkTone = "counted" | "zero" | "pending" | "empty" | "unpaid" | "unpaid_included" | "undecided" | "no_pay";

export interface MarkCellView {
  tone: MarkTone;
  /**
   * What is written in the cell: «1», «0», «Ждёт» or nothing.  The cell is narrow, so the pending mark is the first word
   * of the map's «Ждёт решения»; the legend over the table (SHEET_LEGEND) and the tooltip say the whole of it.
   */
  label: string;
  /** The words for a tooltip and a screen reader. */
  title: string;
  className: string;
}

/** Colour is never the only sign: the label differs too, and the unpaid cell has a dashed frame (it prints). */
export const MARK_CELL_CLASS: Record<MarkTone, string> = {
  counted: "text-slate-800",
  zero: "font-bold text-rose-600 print:text-black",
  pending: "rounded bg-amber-100 px-1 text-[11px] font-semibold text-amber-800 print:bg-transparent print:text-black",
  empty: "text-slate-300",
  unpaid: "rounded border border-dashed border-slate-300 px-1 text-slate-400",
  unpaid_included: "rounded border border-dashed border-slate-400 px-1 text-slate-700",
  undecided: "rounded border border-dashed border-amber-400 bg-amber-50 px-1 text-[11px] font-semibold text-amber-800 print:bg-transparent print:text-black",
  no_pay: "rounded bg-slate-100 px-1 text-[11px] font-semibold text-slate-500 print:bg-transparent print:text-black",
};

/** #154: the cell of an additional lesson whose payment is not decided («?», not in the sum) and of one that is not paid («без»). */
export const UNDECIDED_CELL_LABEL = "?";
export const NO_PAY_CELL_LABEL = "без";
export const UNDECIDED_MARK_HINT = "Дополнительный урок: ждёт решения — в сумму не входит, пока владелец или администратор с доступом к деньгам не решит";
export const NO_PAY_MARK_HINT = "Дополнительный урок не входит в зарплату — 0";

/**
 * #154: the line under the student's name - «не входит в зарплату: 2» (not «без оплаты»: the column «Без оплаты» is the unpaid lessons of the student).  The mark of the sheet does not say what the lesson is for (the server sends the state only),
 * so the words are neutral (since #159 only an additional lesson ends up here: a make-up is an ordinary lesson, P154_API §8 v4); no «доп. урок» in the line.
 */
export function noPayLineText(count: number | null | undefined): string {
  return `не входит в зарплату: ${Math.max(0, Math.floor(Number(count) || 0))}`;
}

/** The cell of an excuse that waits for a decision: the short form of «Ждёт решения», explained by the legend of the sheet. */
export const PENDING_CELL_LABEL = "Ждёт";

/** The dashed «1»: the student was at the lesson, nobody paid for it. */
export const UNPAID_MARK_HINT = "Был на уроке, урок не оплачен — не входит в сумму";
export const UNPAID_INCLUDED_MARK_HINT = "Был на уроке, урок не оплачен — начислен по вашему выбору";

const MARK_TITLE: Record<MarkTone, string> = {
  counted: "Засчитан",
  zero: "Не засчитан",
  pending: `${EXCUSE_REVIEW_LABEL.pending}: уважительная, урок пока засчитан`,
  empty: "Ученика ещё нет в группе",
  unpaid: UNPAID_MARK_HINT,
  unpaid_included: UNPAID_INCLUDED_MARK_HINT,
  undecided: UNDECIDED_MARK_HINT,
  no_pay: NO_PAY_MARK_HINT,
};

/** One cell of the sheet from a mark: the state decides (the server sends both, they agree). */
export function markCell(
  mark: 1 | 0 | null,
  state: MarkState | null | undefined,
  options: { includeUnpaid?: boolean } = {},
): MarkCellView {
  let tone: MarkTone;
  switch (state) {
    case "counted": tone = "counted"; break;
    case "excused_confirmed": tone = "zero"; break;
    case "excused_pending": tone = "pending"; break;
    case "not_in_group": tone = "empty"; break;
    case "unpaid": tone = options.includeUnpaid ? "unpaid_included" : "unpaid"; break;
    case "undecided": tone = "undecided"; break;
    case "no_pay": tone = "no_pay"; break;
    default: tone = mark === 1 ? "counted" : mark === 0 ? "zero" : "empty";
  }
  const label = tone === "pending" ? PENDING_CELL_LABEL
    : tone === "undecided" ? UNDECIDED_CELL_LABEL
      : tone === "no_pay" ? NO_PAY_CELL_LABEL
        : tone === "zero" ? "0" : tone === "empty" ? "" : "1";
  const title = state === "excused_confirmed" ? "Уважительная причина подтверждена: не засчитан" : MARK_TITLE[tone];
  return { tone, label, title, className: MARK_CELL_CLASS[tone] };
}

// ── Money of a line ─────────────────────────────────────────────────────────

function gcd(a: bigint, b: bigint): bigint {
  let x = a;
  let y = b;
  while (y !== BigInt(0)) [x, y] = [y, x % y];
  return x;
}

/**
 * The backend's amount of a line, exactly: `fee x p / 100` per lesson, divided by that lesson's divisor, summed over
 * the lessons in the sum, rounded ONCE (half up, whole sums).  `parts` are `[divisor, number of lessons]` pairs.
 * Multiply first, divide last (BigInt, no float).  `percentHundredths` is the percent times 100.
 * Anything that is not a positive number gives 0.
 */
export function amountByDivisors(
  fee: number | null | undefined,
  percentHundredths: number | null | undefined,
  parts: ReadonlyArray<readonly [number, number]>,
): number {
  if (!fee || fee <= 0 || !percentHundredths || percentHundredths <= 0) return 0;
  const valid = parts.filter(([divisor, lessons]) => Number.isInteger(divisor) && divisor >= 1 && Number.isInteger(lessons) && lessons > 0);
  if (valid.length === 0) return 0;
  let common = BigInt(1);
  for (const [divisor] of valid) {
    const d = BigInt(divisor);
    common = (common / gcd(common, d)) * d;
  }
  let lessonsOverDivisor = BigInt(0); // sum of lessons x (common / divisor)
  for (const [divisor, lessons] of valid) lessonsOverDivisor += BigInt(lessons) * (common / BigInt(divisor));
  const two = BigInt(2);
  const numerator = BigInt(Math.round(fee)) * BigInt(Math.round(percentHundredths)) * lessonsOverDivisor;
  const denominator = BigInt(10000) * common;
  return Number((two * numerator + denominator) / (two * denominator));
}

/** `round_half_up(fee x p / 100 / D x N)`: every lesson with the same divisor. */
export function lineAmount(input: {
  fee: number | null | undefined;
  percentHundredths: number | null | undefined;
  divisor: number;
  lessons: number;
}): number {
  return amountByDivisors(input.fee, input.percentHundredths, [[input.divisor, input.lessons]]);
}

/**
 * `sum(price x p / 100 / D)` over the lessons `[price, divisor]`, rounded ONCE (half up, whole sums), exactly as the
 * backend (`lessons_amount`).  A lesson with no price or a price of 0 adds nothing.
 */
export function amountByPrices(
  percentHundredths: number | null | undefined,
  lessons: ReadonlyArray<readonly [number | null | undefined, number]>,
): number {
  if (!percentHundredths || percentHundredths <= 0) return 0;
  const valid = lessons.filter(([price, divisor]) => price && price > 0 && Number.isInteger(divisor) && divisor >= 1) as Array<readonly [number, number]>;
  if (valid.length === 0) return 0;
  let common = BigInt(1);
  for (const [, divisor] of valid) {
    const d = BigInt(divisor);
    common = (common / gcd(common, d)) * d;
  }
  let weighted = BigInt(0); // sum of price x (common / divisor)
  for (const [price, divisor] of valid) weighted += BigInt(Math.round(price)) * (common / BigInt(divisor));
  const two = BigInt(2);
  const numerator = weighted * BigInt(Math.round(percentHundredths));
  const denominator = BigInt(10000) * common;
  return Number((two * numerator + denominator) / (two * denominator));
}

/**
 * A mark carries a price iff the server priced it: `price_source` is set (a priced mark with no price that day carries
 * "none").  The API sends `{price: null, price_source: null}` for a mark of a sheet saved before #105, so `price` alone
 * (null both for «no price that day» and for «never priced») cannot tell the two apart - exactly the server's `priced`.
 */
export function isPricedMark(mark: { price_source?: string | null }): boolean {
  return mark.price_source !== null && mark.price_source !== undefined;
}

/**
 * The amount of a line from its marks: the counted and the pending-excuse lessons, plus the unpaid ones when «начислить» is
 * on; each lesson with its own divisor (`null` = the sheet's default) and its own price - the server's rule
 * (`compute_line` / `recompute_line`): the price of a priced mark (#105; null: none that day, worth nothing), else
 * `fee` (a mark of a sheet saved before #105 is not priced: the line's `source_fee`).  `overridden`: the owner's
 * overwrite of the price replaces the price of EVERY lesson with `fee`.
 */
export function marksAmount(input: {
  fee: number | null | undefined;
  percentHundredths: number | null | undefined;
  marks: ReadonlyArray<Pick<PayrollMark, "state" | "divisor"> & { price?: number | null; price_source?: string | null }>;
  includeUnpaid: boolean;
  defaultDivisor: number;
  overridden?: boolean;
}): number {
  const lessons: Array<[number | null | undefined, number]> = [];
  for (const mark of input.marks) {
    const inSum = mark.state === "counted" || mark.state === "excused_pending" || (input.includeUnpaid && mark.state === "unpaid");
    if (!inSum) continue;
    const own = input.overridden || !isPricedMark(mark) ? input.fee : mark.price;
    lessons.push([own, mark.divisor ?? input.defaultDivisor]);
  }
  return amountByPrices(input.percentHundredths, lessons);
}

// ── Edits of an open sheet ──────────────────────────────────────────────────

/**
 * What the owner changed on a sheet and has not saved.  UX-2: the price and the rate are not edited on a sheet (the price
 * is set in «Цены групп» and the card of the student, the rate in «Сотрудники»); only «начислить» is.
 */
export interface SheetEdits {
  /** Line key (`line_key`, else the membership id) -> «начислить» (the unpaid lessons of the student are paid to the teacher too). */
  include: Record<string, boolean>;
}

export const EMPTY_EDITS: SheetEdits = { include: {} };

/** Something the owner changed differs from the sheet as the server sent it. */
export function editsDirty(edits: SheetEdits): boolean {
  return Object.keys(edits.include).length > 0;
}

/** The key of a sheet line: its `line_key`, or the membership id of a line that is not split. */
export function lineKeyOf(line: Pick<PayrollLine, "line_key" | "membership_id">): string {
  return line.line_key || line.membership_id;
}

function findLine(sheet: PayrollSheet, key: string): PayrollLine | undefined {
  return sheet.lines.find((line) => lineKeyOf(line) === key);
}

export function setIncludeEdit(edits: SheetEdits, sheet: PayrollSheet, lineKey: string, include: boolean): SheetEdits {
  const line = findLine(sheet, lineKey);
  if (!line) return edits;
  const next = { ...edits.include };
  if (include === line.include_unpaid) delete next[lineKey];
  else next[lineKey] = include;
  return { ...edits, include: next };
}

/** Lesson types of a sheet, in the order of the forms. */
export function sheetLessonTypes(sheet: Pick<PayrollSheet, "lines" | "percents">): LessonType[] {
  const found = new Set<LessonType>();
  for (const line of sheet.lines) found.add(line.lesson_type);
  for (const key of Object.keys(sheet.percents ?? {})) found.add(normalizeLessonType(key));
  return [...found].sort((a, b) => lessonTypeOrder(a) - lessonTypeOrder(b));
}

export interface LineView {
  line: PayrollLine;
  include: boolean;
  /** The server's amount for a line nobody touched, the preview of the formula for an edited one. */
  amount: number;
  edited: boolean;
}

export function buildLineViews(sheet: PayrollSheet, edits: SheetEdits): LineView[] {
  // a month paid for ALL the held lessons has no unpaid lessons and no «начислить»: nothing is edited, nothing is included (the server refuses `include_unpaid` there)
  const held = isHeld(sheet);
  return sheet.lines.map((line) => {
    const id = lineKeyOf(line);
    const edited = !held && id in edits.include;
    const include = held ? false : edited ? edits.include[id] : line.include_unpaid;
    return {
      line,
      include,
      edited,
      amount: edited
        // the server's rule: an unpriced mark (a sheet saved before #105) is worth the line's `source_fee`; a price the owner
        // overwrote on an older sheet replaces every price
        ? marksAmount({
          fee: line.fee_overridden ? line.monthly_fee : line.source_fee,
          percentHundredths: serverPercentHundredths(line.percent),
          marks: line.marks,
          includeUnpaid: include,
          defaultDivisor: sheet.divisor_default,
          overridden: Boolean(line.fee_overridden),
        })
        : line.amount,
    };
  });
}

export interface MarkColumn {
  key: string;
  date: string;
  lessonId: string;
}

export interface SheetBlock {
  /** The block key of the server (`<group>` or `<group>:<type>`): one block per group and lesson type. */
  key: string;
  groupId: string;
  groupName: string;
  lessonType: LessonType;
  /** LOGIC-A F14: every type of lessons the lines of the group had in the month (more than one when the type changed inside it). */
  lessonTypes: LessonType[];
  lessonTime: string | null;
  columns: MarkColumn[];
  lines: LineView[];
  counted: number;
  unpaid: number;
  amount: number;
}

/** Column of a lesson: (date, lesson id), so two lessons of a group in one day are two columns. */
export function columnKey(date: string, lessonId: string): string {
  return `${date}|${lessonId}`;
}

export function markFor(line: PayrollLine, column: MarkColumn): PayrollMark | undefined {
  return line.marks.find((mark) => columnKey(mark.date, mark.lesson_id) === column.key);
}

/** The blocks the server sends (`groups`, with their date columns), the students of a block by name; sums follow the edits. */
export function buildBlocks(sheet: PayrollSheet, views: LineView[]): SheetBlock[] {
  const sortDates = (list: PayrollBlockDate[]) => list.sort((x, y) => (x.date === y.date ? x.lesson_id.localeCompare(y.lesson_id) : x.date.localeCompare(y.date)));
  // LOGIC-A F14: the server sends ONE block per (group, lesson type): `block_key` is the group id, or `<group>:<type>` when the group
  // changed its type inside the month; the lines of a block are the lines of that group and (for a keyed block) that type.
  const blocks = new Map<string, PayrollGroupBlock>();
  for (const group of sheet.groups ?? []) {
    const key = group.block_key || group.group_id;
    if (!blocks.has(key)) blocks.set(key, { ...group, block_key: key, dates: [...(group.dates ?? [])] });
  }
  const typesOfGroup = new Map<string, Set<string>>();
  for (const view of views) {
    const set = typesOfGroup.get(view.line.group_id) ?? new Set<string>();
    set.add(normalizeLessonType(view.line.lesson_type));
    typesOfGroup.set(view.line.group_id, set);
  }
  const blockOf = (view: LineView): string => {
    const line = view.line;
    const typed = `${line.group_id}:${normalizeLessonType(line.lesson_type)}`;
    if (blocks.has(typed)) return typed;
    if (blocks.has(line.group_id)) return line.group_id;
    // a sheet that came without blocks (an older answer): one per group, one per type when the group has several
    return (typesOfGroup.get(line.group_id)?.size ?? 1) > 1 ? typed : line.group_id;
  };
  const lines = new Map<string, LineView[]>();
  for (const view of views) {
    const key = blockOf(view);
    lines.set(key, [...(lines.get(key) ?? []), view]);
    if (!blocks.has(key)) {
      const dates = new Map<string, PayrollBlockDate>();
      for (const other of views.filter((candidate) => blockOf(candidate) === key)) {
        for (const mark of other.line.marks) dates.set(columnKey(mark.date, mark.lesson_id), { date: mark.date, lesson_id: mark.lesson_id });
      }
      blocks.set(key, {
        block_key: key, group_id: view.line.group_id, group_name: view.line.group_name, lesson_type: view.line.lesson_type, lesson_time: view.line.lesson_time,
        percent: view.line.percent, dates: sortDates([...dates.values()]), line_count: 0, counted: 0, unpaid: 0, total_amount: 0,
      });
    }
  }
  return [...blocks.entries()]
    .map(([key, group]): SheetBlock => {
      const own = [...(lines.get(key) ?? [])].sort((a, b) => a.line.student_name.localeCompare(b.line.student_name, "ru"));
      const types = [...new Set(own.map((view) => normalizeLessonType(view.line.lesson_type)))].sort((a, b) => lessonTypeOrder(a) - lessonTypeOrder(b));
      return {
        key,
        groupId: group.group_id,
        groupName: group.group_name,
        lessonType: normalizeLessonType(group.lesson_type),
        lessonTypes: types.length > 0 ? types : [normalizeLessonType(group.lesson_type)],
        lessonTime: group.lesson_time,
        columns: group.dates.map((item) => ({ key: columnKey(item.date, item.lesson_id), date: item.date, lessonId: item.lesson_id })),
        lines: own,
        counted: own.reduce((sum, view) => sum + view.line.counted, 0),
        unpaid: own.reduce((sum, view) => sum + view.line.unpaid, 0),
        amount: own.reduce((sum, view) => sum + view.amount, 0),
      };
    })
    .filter((block) => block.lines.length > 0);
}

/** The sheet's total: the server's number while nothing is edited, else the sum of the lines. */
export function sheetTotal(sheet: PayrollSheet, views: LineView[], edits: SheetEdits): number {
  return editsDirty(edits) ? views.reduce((sum, view) => sum + view.amount, 0) : sheet.total_amount;
}

/** The unpaid lessons the owner has chosen to pay to the teacher («начислено 7»). */
export function accruedUnpaid(views: LineView[]): number {
  return views.reduce((sum, view) => sum + (view.include ? view.line.unpaid : 0), 0);
}

// ── The price column of a line ──────────────────────────────────────────────

export interface PriceCellView {
  /** «450 000 сум» or «нет цены» (the cell then has a «задать» link). */
  text: string;
  /** No price: the cell shows «нет цены» and a link to where it is set. */
  missing: boolean;
  /** «индивидуальная» (the student's own price) / «вручную» (an overwrite on a sheet saved before UX-2); null for the group's price. */
  tag: string | null;
  /** A small note under the price («цена менялась», «цена не задана на 2 урока месяца»); null when there is nothing to say. */
  note: string | null;
  /** The steps of a price that changed inside the month, for the note's tooltip; null otherwise. */
  steps: string | null;
}

/** The price of a line as the sheet shows it: text only, nothing to type. */
export function priceCellView(
  line: Pick<PayrollLine, "monthly_fee" | "counted" | "unpaid" | "price_source" | "fee_overridden" | "price_changed" | "price_steps" | "no_price_lessons">,
): PriceCellView {
  const hasLessons = line.counted > 0 || line.unpaid > 0;
  const fee = line.monthly_fee;
  if (fee === null || fee === undefined) {
    // a line without lessons costs nothing either way: no reason to ask for a price
    return { text: hasLessons ? "нет цены" : "—", missing: hasLessons, tag: null, note: null, steps: null };
  }
  const tag = line.fee_overridden ? "вручную" : line.price_source === "override" ? "индивидуальная" : null;
  const lacking = line.fee_overridden ? 0 : (line.no_price_lessons ?? 0);
  if (lacking > 0) {
    return { text: formatMoney(fee), missing: false, tag, note: `цена не задана на ${lacking} ${pluralRu(lacking, ["урок", "урока", "уроков"])} месяца`, steps: null };
  }
  if (!line.fee_overridden && line.price_changed) {
    const steps = ["Цена менялась в течение месяца: каждый урок посчитан по цене своего дня.", ...(line.price_steps ?? []).map(priceStepLine)].join("\n");
    return { text: formatMoney(fee), missing: false, tag, note: "цена менялась", steps };
  }
  return { text: formatMoney(fee), missing: false, tag, note: null, steps: null };
}

function priceStepLine(step: PayrollPriceStep): string {
  const amount = step.amount === null || step.amount === undefined ? "цена не задана" : formatMoney(step.amount);
  return `с ${formatDayMonthRu(step.date)} — ${amount}`;
}

// ── What goes to the server ─────────────────────────────────────────────────

/** Only the lines whose «начислить» the owner changed. */
export function buildLineOverrides(sheet: PayrollSheet, edits: SheetEdits): PayrollLineOverride[] {
  const out: PayrollLineOverride[] = [];
  for (const line of sheet.lines) {
    const key = lineKeyOf(line);
    if (key in edits.include) out.push({ membership_id: line.membership_id, ...(line.line_key ? { line_key: line.line_key } : {}), include_unpaid: edits.include[key] });
  }
  return out;
}

export const NOTE_MAX_LENGTH = 300;

export function cleanNote(text: string): string | undefined {
  const note = text.trim().slice(0, NOTE_MAX_LENGTH);
  return note || undefined;
}

/** `existingRevision`: the version of the sheet the teacher already has for the month (required then), else null. */
export function buildSaveBody(sheet: PayrollSheet, edits: SheetEdits, note: string, existingRevision: number | null, confirmOpenLessons?: boolean): PayrollSaveBody {
  const overrides = buildLineOverrides(sheet, edits);
  const body: PayrollSaveBody = { month: sheet.month, teacher_id: sheet.teacher_id };
  if (overrides.length > 0) body.line_overrides = overrides;
  const cleaned = cleanNote(note);
  if (cleaned) body.note = cleaned;
  if (existingRevision !== null) body.revision = existingRevision;
  // The preview the owner is looking at: if the data moved since, the server saves nothing.
  if (sheet.source_fingerprint) body.expected_fingerprint = sheet.source_fingerprint;
  if (confirmOpenLessons !== undefined) body.confirm_open_lessons = confirmOpenLessons;
  return body;
}

/** «Пересчитать» is the same body with `recalculate`.  No rate and no price in it: the server takes the stored ones. */
export function buildPatchBody(
  sheet: PayrollSheet,
  edits: SheetEdits,
  note: string,
  options: { recalculate?: boolean; expectedFingerprint?: string | null; confirmOpenLessons?: boolean } = {},
): PayrollPatchBody {
  const body: PayrollPatchBody = { revision: sheet.revision ?? 1 };
  const overrides = buildLineOverrides(sheet, edits);
  if (overrides.length > 0) body.line_overrides = overrides;
  if (options.recalculate) {
    body.recalculate = true;
    // The data the owner looked at: if it moved since, the server refuses (409 SHEET_DATA_CHANGED) instead of saving other sums.
    if (options.expectedFingerprint) body.expected_fingerprint = options.expectedFingerprint;
  }
  const cleaned = cleanNote(note);
  if (cleaned) body.note = cleaned;
  if (options.confirmOpenLessons !== undefined) body.confirm_open_lessons = options.confirmOpenLessons;
  return body;
}

// ── The rate of a teacher (set in «Сотрудники», UX-2) ───────────────────────

/** «50%», «33,5%»: a rate in a line of text (a plain percent sign, no space). */
export function percentShort(value: string | number | null | undefined): string {
  const text = percentInputText(value);
  return text ? `${text}%` : "—";
}

/** The dialog of a teacher's rate; `month` (the payroll month the owner came from) is what the dialog starts the rate in. */
export function teacherRateHref(teacherId: string, month?: string | null): string {
  const base = `/owner/teachers?teacher=${encodeURIComponent(teacherId)}`;
  return month && isMonthParam(month) ? `${base}&month=${month}` : base;
}

function typeOrderCompare(a: LessonType, b: LessonType): number {
  return lessonTypeOrder(a) - lessonTypeOrder(b);
}

/** «Группа 50% · Индивидуально 40%»; a type with no rate says «не задана».  null when there is nothing to say. */
export function rateParts(rates: ReadonlyArray<{ type: LessonType; percent: string | null }>): string[] {
  return [...rates]
    .sort((a, b) => typeOrderCompare(a.type, b.type))
    .map((entry) => (entry.percent === null ? `${lessonTypeLabel(entry.type)} не задана` : `${lessonTypeLabel(entry.type)} ${percentShort(entry.percent)}`));
}

/** The «?» of the column «Ставка» of the month: only the kinds of lessons the teacher held in that month are shown. */
export const RATE_COLUMN_HINT = "Ставки по видам занятий, которые были в этом месяце. Все ставки преподавателя — в «Сотрудниках».";

export interface RateSummary {
  /** «Группа 50% · Индивидуально 40%», «Не задана», «Группа 50% · Индивидуально не задана». */
  text: string;
  /** At least one type has no rate: the cell gets «Указать». */
  missing: boolean;
}

/** The rate cell of a teacher's month row. */
export function monthRateSummary(teacher: Pick<PayrollMonthTeacher, "rates" | "missing_rates" | "lesson_types">): RateSummary {
  const rates = teacher.rates ?? {};
  const missingTypes = (teacher.missing_rates ?? []).map(normalizeLessonType);
  const types = new Set<LessonType>([...Object.keys(rates).map(normalizeLessonType), ...missingTypes]);
  const entries = [...types].map((type) => ({ type, percent: rates[type] ?? null }));
  const missing = entries.some((entry) => entry.percent === null);
  if (entries.length === 0) return { text: "—", missing: false };
  if (entries.every((entry) => entry.percent === null)) return { text: "Не задана", missing: true };
  return { text: rateParts(entries).join(" · "), missing };
}

const RATE_SHORT_LABEL: Record<LessonType, string> = { group: "Группа", mini_group: "Мини-гр.", pair: "Парный", individual: "Индив." };

/**
 * The rate cell of a row of the month list, as SHORT lines one under the other («Группа 50%» / «Индив. 60%»: no «·», nothing that breaks in the middle of a word, UX round of the owner 05.11).
 * `none`: no rate at all (the cell says «Не задана» and has the link «Указать»); a kind with no rate is «Парный — нет ставки».
 */
export function monthRateLines(teacher: Pick<PayrollMonthTeacher, "rates" | "missing_rates" | "lesson_types">): { lines: string[]; missing: boolean; none: boolean } {
  const rates = teacher.rates ?? {};
  const missingTypes = (teacher.missing_rates ?? []).map(normalizeLessonType);
  const types = new Set<LessonType>([...Object.keys(rates).map(normalizeLessonType), ...missingTypes]);
  const entries = [...types].map((type) => ({ type, percent: rates[type] ?? null })).sort((a, b) => typeOrderCompare(a.type, b.type));
  const missing = entries.some((entry) => entry.percent === null);
  if (entries.length === 0 || entries.every((entry) => entry.percent === null)) return { lines: [], missing: entries.length > 0, none: entries.length > 0 };
  return { lines: entries.map((entry) => (entry.percent === null ? `${RATE_SHORT_LABEL[entry.type]} — нет ставки` : `${RATE_SHORT_LABEL[entry.type]} ${percentShort(entry.percent)}`)), missing, none: false };
}

export const UNDECIDED_HINT = "Дополнительные уроки ждут решения: пока их не решили, в сумму они не входят. Решите «Включить в зарплату / Не включать» в «Заменах».";

/** «1 дополнительный урок ждёт решения» (re-audit С1: the word of the dictionary, with the number from the data). */
export const undecidedLessonsItem = (n: number): string => `${n} ${pluralRu(n, ["дополнительный урок ждёт решения", "дополнительных урока ждут решения", "дополнительных уроков ждут решения"])}`;

/**
 * What of a teacher's month NEEDS AN ACTION (UX pack §5.2-бис): an unfinished lesson, an excuse that waits, a missing price, an additional lesson nobody decided - and the saved salary that CHANGED
 * («Зарплата изменилась на −45 000 сум — сохраните новую сумму»).  Each item is a link to where it is done.  «N учеников не оплатили часть уроков» is a note, not an action: it stays on the sheet.
 * The row does not print them under the name any more: they are the items of its ONE status chip («Требует действия», `rowStatus`) and the block «Что нужно сделать» of the sheet.
 */
export function teacherAttention(teacher: Pick<PayrollMonthTeacher, "warnings" | "undecided_lessons"> & { sheet?: Pick<PayrollMonthSheetRef, "id" | "stale"> | null; payout?: Pick<NonNullable<PayrollMonthTeacher["payout"]>, "changed_by" | "fresh_total"> | null }): WarningView[] {
  const views = warningViews(teacher.warnings).filter((view) => view.key !== "unpaid");
  const undecided = Math.max(0, Math.floor(Number(teacher.undecided_lessons) || 0));
  if (undecided > 0) {
    views.push({
      key: "undecided",
      text: `${undecided} ${pluralRu(undecided, ["доп. урок ждёт решения", "доп. урока ждут решения", "доп. уроков ждут решения"])}`,   // the short form of the narrow list (UX pack §5.2-бис); the block of the sheet has room for the full word (re-audit С1)
      href: "/owner/substitutions", tone: "warning", hint: UNDECIDED_HINT, target: "Замены", button: "Решить",
    });
  }
  const changed = changedItem(teacher);
  if (changed) views.push(changed);
  return views;
}

/**
 * The items of the block «Что нужно сделать» on top of the sheet of a teacher (UX pack §5.2-бис): what its warnings name (an unfinished lesson - «Отметить», an excuse - «Решить», no price), the
 * additional lessons nobody decided («Решить»), and the saved salary that CHANGED («Сохранить новую сумму»).  Only what needs an action; «N учеников не оплатили часть уроков» is a note.
 * `counts` are the FRESH warnings of the month (a saved sheet) or the sheet's own (a calculation not saved yet).
 */
export function sheetTodoItems(input: {
  counts: PayrollSheetWarnings | PayrollMonthWarnings | null | undefined;
  noFeeHref?: string;
  openUnknown?: boolean;
  undecidedVisits?: number | null;
  /** The additional LESSONS that wait (the month overview of the teacher): the item says their number. */
  undecidedLessons?: number | null;
  changed?: WarningView | null;
}): WarningView[] {
  const items = input.counts ? warningViews(input.counts, { noFeeHref: input.noFeeHref, openUnknown: input.openUnknown }).filter((view) => view.key !== "unpaid") : [];
  const lessons = Math.max(0, Math.floor(Number(input.undecidedLessons) || 0));
  if (lessons > 0 || (input.undecidedVisits ?? 0) > 0) {
    items.push({ key: "undecided", text: lessons > 0 ? undecidedLessonsItem(lessons) : "Дополнительные уроки ждут решения", href: "/owner/substitutions", tone: "warning", hint: UNDECIDED_HINT, target: "Замены", button: "Решить" });
  }
  if (input.changed) items.push(input.changed);
  return items;
}

/** The saved salary moved after the saving: the item «Зарплата изменилась на −45 000 сум — сохраните новую сумму» (the button of the sheet saves it). null when nothing moved. */
export function changedItem(teacher: { sheet?: Pick<PayrollMonthSheetRef, "id" | "stale"> | null; payout?: { changed_by?: number | null; fresh_total?: number | null } | null }): WarningView | null {
  const sheet = teacher.sheet;
  if (!sheet || !sheet.stale) return null;
  const delta = teacher.payout && teacher.payout.fresh_total !== null && teacher.payout.fresh_total !== undefined ? Number(teacher.payout.changed_by) || 0 : null;
  const text = delta === null || delta === 0 ? "Данные изменились — проверьте и сохраните новую сумму" : `Зарплата изменилась на ${formatSignedMoney(delta)} — сохраните новую сумму`;
  return { key: "changed", text, href: `/owner/payroll/${encodeURIComponent(sheet.id)}`, tone: "warning", hint: statusChangedHint(), target: "Ведомость преподавателя", button: "Сохранить новую сумму" };
}
const statusChangedHint = (): string => "Сохранённая зарплата не меняется сама: откройте её и сохраните новую сумму — появится новая версия.";

/**
 * The ONE status chip of a row (UX pack §5.2-бис), by priority: 1. «Требует действия» (amber, no counter: the items are in the list that opens); its items open on hover, tap or focus); 2. «Не рассчитано»; 3. «Сохранено 05.11».
 * `items` are the action items of the first kind (a changed salary is one of them).
 */
export interface RowStatusView {
  tone: "todo" | "none" | "saved";
  label: string;
  items: WarningView[];
}

/** Money-1 V7: the row of a teacher with no lessons and no sheet in the month whose ADVANCE of the earlier months is carried on (often a removed one). */
export type AdvanceFields = Pick<PayrollMonthTeacher, "advance_only" | "carry_in" | "member_active">;
export const isAdvanceRow = (teacher: Pick<PayrollMonthTeacher, "advance_only">): boolean => teacher.advance_only === true;
/** Step 2: a row that is only there for the remarks of its teacher: no sums, no «Рассчитать», not in «Рассчитать всех», not in the totals and in the «N из M» of the page. */
export const isRemarkOnlyRow = (teacher: Pick<PayrollMonthTeacher, "remark_only">): boolean => teacher.remark_only === true;
/** The teachers that are PAYROLL rows of the month (an advance row and a remark-only row are neither: they have nothing to calculate and save). */
export const isPayrollRow = (teacher: Pick<PayrollMonthTeacher, "advance_only" | "remark_only">): boolean => teacher.advance_only !== true && teacher.remark_only !== true;
/** Open remarks of a row as a whole number (0 when the server did not say). */
export const openRemarksOf = (teacher: Pick<PayrollMonthTeacher, "open_remarks">): number => Math.max(0, Math.round(Number(teacher.open_remarks) || 0));
export const ADVANCE_LABEL = "Аванс";
export const ADVANCE_META = "Уроков в месяце нет · аванс прошлых месяцев";
/** The quiet line of a row that is there only for the remarks of its teacher. */
export const REMARK_ONLY_META = "Уроков в месяце нет";
export const REMOVED_TAG = "Удалён из центра";
/** The place of the button: a row of an advance has no sheet to calculate or open. */
export const NO_SHEET_TEXT = "Ведомости нет";
export const advanceHint = (carry: number): string =>
  `Выплачено вперёд ${formatMoney(carry)}. Покроется начислениями в следующих месяцах или останется как долг преподавателя`;

export function rowStatus(teacher: Pick<PayrollMonthTeacher, "sheet" | "payout" | "warnings" | "undecided_lessons"> & Pick<PayrollMonthTeacher, "advance_only">): RowStatusView {
  if (isAdvanceRow(teacher)) return { tone: "none", label: ADVANCE_LABEL, items: [] };   // an advance is a fact, not a task: never in «Требует действия»
  const items = teacherAttention(teacher);
  if (items.length > 0) return { tone: "todo", label: "Требует действия", items };
  const base = sheetStatus(teacher.sheet);
  return { tone: base.tone === "none" ? "none" : "saved", label: base.label, items: [] };
}

// ── the bar over the page «Зарплата»: the months where the saved salary changed (UX pack §5.1-тер) ───────

export interface ChangedPayrollMonth {
  /** `YYYY-MM` */
  month: string;
  /** How many saved sheets of the month changed after the saving. */
  teachers: number;
}

export interface ChangedMonthsBar {
  /** «Зарплата изменилась в закрытых месяцах: сентябрь — 2 преподавателя, октябрь — 1.» */
  text: string;
  /** «Открыть сентябрь»: the oldest of them. */
  button: string;
  month: string;
}

/**
 * The amber bar over the summary of the page (any month): the OTHER months whose saved salary changed after the saving - the change that no window of a payment shows any more.  null when there is none
 * (the month on the page has its own chips in the list).  The first month has the noun, the next ones only the number (the owner's wording).
 */
export function changedMonthsBar(items: ReadonlyArray<ChangedPayrollMonth> | null | undefined, currentMonth: string, today: string): ChangedMonthsBar | null {
  const others = [...(items ?? [])].filter((item) => item.month !== currentMonth && Number(item.teachers) > 0).sort((a, b) => a.month.localeCompare(b.month));
  if (others.length === 0) return null;
  const parts = others.map((item, index) => `${monthLabel(item.month, today)} — ${item.teachers}${index === 0 ? ` ${pluralRu(item.teachers, ["преподаватель", "преподавателя", "преподавателей"])}` : ""}`);
  return { text: `Зарплата изменилась в закрытых месяцах: ${parts.join(", ")}.`, button: `Открыть ${monthLabel(others[0].month, today)}`, month: others[0].month };
}

// ── The page of a month ─────────────────────────────────────────────────────

export interface CalculationGate {
  /** «Рассчитать всех» may run: there is somebody to calculate and every one of them has a rate. */
  ready: boolean;
  /** Teachers with no rate for some kind of lessons. */
  missing: number;
  total: number;
  /** The one short hint of the disabled button; null when it is on. */
  text: string | null;
}

export const ALL_SAVED_TEXT = "Зарплата сохранена у всех преподавателей";

/** The small line under the sum of a row (L1): what the number is - «начислено сейчас» (an open month) or «сохранено» (a saved sum). */
export function teacherSumCaption(sum: { fresh: boolean }): string {
  return sum.fresh ? "начислено сейчас" : "сохранено";
}

/** The header of the column of the list (L1): the number is the salary, whatever state the month is in. */
export const SALARY_COLUMN = "Зарплата";

/**
 * The teachers «Рассчитать всех» computes: those WITHOUT a saved sheet for the month.  A bulk action never gives a saved sheet
 * a new version (a clean one needs none; a changed one is recalculated from its own card).
 */
export function calculationScope<T extends Pick<PayrollMonthTeacher, "sheet"> & Partial<Pick<PayrollMonthTeacher, "advance_only" | "remark_only">>>(teachers: ReadonlyArray<T>): T[] {
  return teachers.filter((teacher) => !teacher.sheet && isPayrollRow(teacher));   // an advance row and a remark-only row have no lessons to calculate
}

/**
 * «Рассчитать всех» works on the teachers with no saved sheet and waits until each of them has a rate (the count of those left
 * is said, nothing red).  When every teacher already has a saved sheet it is off and says so.
 */
export function calculationGate(teachers: ReadonlyArray<Pick<PayrollMonthTeacher, "missing_rates" | "sheet"> & Partial<Pick<PayrollMonthTeacher, "advance_only" | "remark_only">>>): CalculationGate {
  const scope = calculationScope(teachers);
  const total = scope.length;
  const missing = scope.filter((teacher) => (teacher.missing_rates ?? []).length > 0).length;
  const people = pluralRu(missing, ["преподавателя", "преподавателей", "преподавателей"]);
  return {
    ready: total > 0 && missing === 0,
    missing,
    total,
    text: missing > 0 ? `Не задана ставка у ${missing} ${people}` : teachers.some(isPayrollRow) && total === 0 ? ALL_SAVED_TEXT : null,
  };
}

// ── the summary and the rows of the list of a month (UX pack §5.2) ─────────────────────────────────────

/** The rest of a teacher's month, as the column «Остаток» says it. */
export type RestKind = "none" | "left" | "ahead" | "more" | "done";

export interface TeacherMonthNumbers {
  /** The salary the list names (`teacherMonthSum`); null: nothing is saved for the teacher. */
  salary: number | null;
  /** «начислено сейчас» (an open month is by what is accrued now) or «сохранено». */
  caption: string | null;
  /** The saved sum an open month moved away from («было 120 834»): the change of the sum is said under the number, not by a chip.  null: it did not move. */
  was: number | null;
  /** Paid out so far; null: no sheet, so no payout state. */
  paid: number | null;
  /**
   * `left`: still to pay out (a plain number); `ahead`: paid MORE than accrued in an open month («вперёд 74 166», the rest of the month covers it); `more`: the same in a closed month («больше на 16 666»,
   * it is taken off the next payout); `done`: paid in full («выплачено ✓»); `none`: nothing to say.
   */
  rest: { kind: RestKind; amount: number };
}

/** The numbers of a row of the list - the ONE place both the row and the tiles of the summary read them (LESSONS 104). */
export function teacherMonthNumbers(teacher: Pick<PayrollMonthTeacher, "sheet" | "payout"> & Partial<AdvanceFields>): TeacherMonthNumbers {
  // «вперёд 50 000»: the advance of the earlier months, carried on into a month with no lessons (the tile «Выплачено вперёд» adds it up with the rest)
  if (!teacher.sheet && teacher.advance_only === true) return { salary: null, caption: null, was: null, paid: null, rest: { kind: "ahead", amount: Math.max(0, Math.round(Number(teacher.carry_in) || 0)) } };
  if (!teacher.sheet) return { salary: null, caption: null, was: null, paid: null, rest: { kind: "none", amount: 0 } };
  const sum = teacherMonthSum(teacher);
  const payout = teacher.payout;
  if (!payout) return { salary: sum.amount, caption: teacherSumCaption(sum), was: null, paid: null, rest: { kind: "none", amount: 0 } };
  const was = sum.fresh && payout.fresh_total !== null && payout.saved_total !== payout.fresh_total ? payout.saved_total : null;
  const paid = payout.paid ?? 0;
  const balance = payout.balance ?? 0;
  let rest: TeacherMonthNumbers["rest"];
  if (balance > 0) rest = { kind: "left", amount: balance };
  else if (balance < 0) rest = { kind: payout.basis === "fresh" ? "ahead" : "more", amount: -balance };
  else rest = paid > 0 ? { kind: "done", amount: 0 } : { kind: "none", amount: 0 };
  return { salary: sum.amount, caption: teacherSumCaption(sum), was, paid, rest };
}

export interface MonthTile {
  /** A quiet line under the number (re-audit С16). */
  note?: string;
  key: "accrued" | "paid" | "left" | "ahead";
  label: string;
  value: number;
}

export interface MonthTotals {
  tiles: MonthTile[];
  /** «сохранено 2 из 3» */
  saved: string;
  /** A month that is going on: the sums are accrued by now (and preliminary). */
  running: boolean;
}

/**
 * The four tiles over the list (UX pack §5.2): «Начислено на сегодня» (a finished month: «К выплате за октябрь») · «Выплачено» · «Осталось выплатить» · «Выплачено вперёд» (a finished month: «Выплачено больше»; only
 * when there is such a sum).  Every number is the sum of the SAME numbers the rows show (`teacherMonthNumbers`), so the tiles and the table can never disagree.
 */
export function monthTotals(month: string, teachers: ReadonlyArray<Pick<PayrollMonthTeacher, "sheet" | "payout"> & Partial<AdvanceFields> & Partial<Pick<PayrollMonthTeacher, "remark_only">>>, monthOpen: boolean): MonthTotals {
  const rows = teachers.map(teacherMonthNumbers);
  const total = (pick: (row: TeacherMonthNumbers) => number) => rows.reduce((all, row) => all + pick(row), 0);
  const over = total((row) => (row.rest.kind === "ahead" || row.rest.kind === "more" ? row.rest.amount : 0));
  const tiles: MonthTile[] = [
    { key: "accrued", label: monthOpen ? "Начислено на сегодня" : `К выплате за ${monthNameRu(month).toLowerCase()}`, value: total((row) => row.salary ?? 0) },
    { key: "paid", label: "Выплачено", value: total((row) => row.paid ?? 0) },
    // re-audit С16: «Начислено − Выплачено» does not give «Осталось выплатить» when something was paid AHEAD (that sum stands in the next tile): the tile says so, so the three add up in the head
    { key: "left", label: "Осталось выплатить", value: total((row) => (row.rest.kind === "left" ? row.rest.amount : 0)), ...(over > 0 ? { note: "без учёта выплаченного вперёд" } : {}) },
  ];
  if (over > 0) tiles.push({ key: "ahead", label: monthOpen ? "Выплачено вперёд" : "Выплачено больше", value: over });
  return { tiles, saved: `сохранено ${teachers.filter((teacher) => teacher.sheet).length} из ${teachers.filter(isPayrollRow).length}`, running: monthOpen };
}

/**
 * The sum the list names for a teacher with a saved sheet (D-2 of the walk of 05.11): an OPEN month (`payout.basis` is `fresh`, the field of the server - no dates are looked at) is by what is
 * accrued NOW (`payout.fresh_total`, the number of the card of the sheet), otherwise it is the saved total of the sheet.  The payout chip and the line «выплачено / переплачено» of the list
 * come from the same `payout`, so the list and the sheet say one thing.
 */
export function teacherMonthSum(teacher: Pick<PayrollMonthTeacher, "sheet" | "payout">): { amount: number; fresh: boolean } {
  const payout = teacher.payout;
  if (payout && payout.basis === "fresh" && typeof payout.fresh_total === "number") return { amount: payout.fresh_total, fresh: true };
  return { amount: teacher.sheet?.total_amount ?? 0, fresh: false };
}

export type RowActionKind = "calculate" | "open";

/**
 * One action per row, by the status: nothing saved -> «Рассчитать», saved -> «Открыть».  A sheet whose data changed is opened
 * too: its card shows the difference and the one «Пересчитать» (a single path to a new version), the chip stays «Есть изменения».
 */
export function rowAction(sheet: Pick<PayrollMonthSheetRef, "stale"> | null | undefined): { kind: RowActionKind; label: string } {
  if (!sheet) return { kind: "calculate", label: "Рассчитать" };
  return { kind: "open", label: "Открыть" };
}

/** «4 урока» - a teacher's lessons of the month, in the quiet line under the name (the page says it is the month). */
export function lessonsCountText(count: number): string {
  return `${count} ${pluralRu(count, ["урок", "урока", "уроков"])}`;
}

export type StatusChipTone = "none" | "saved" | "changed";

export interface SheetStatusView {
  tone: StatusChipTone;
  label: string;
}

/** «16.10» of the moment a sheet was saved (a naive-UTC timestamp on the business calendar). */
export function savedDayMonth(updatedAt: string | null | undefined): string {
  return formatDayMonthRu(utcNaiveToBusinessIsoDate(updatedAt));
}

/** One chip: «Не рассчитано» / «Сохранено 16.10» / «Есть изменения»; a chip starts with a capital letter. */
export function sheetStatus(sheet: Pick<PayrollMonthSheetRef, "stale" | "updated_at"> | null): SheetStatusView {
  if (!sheet) return { tone: "none", label: "Не рассчитано" };
  if (sheet.stale) return { tone: "changed", label: "Данные изменились" };
  const day = savedDayMonth(sheet.updated_at);
  return { tone: "saved", label: day ? `Сохранено ${day}` : "Сохранено" };
}

export const STATUS_CHIP_TONE: Record<StatusChipTone, ChipTone> = { none: "neutral", saved: "ok", changed: "warn" };
export const STATUS_CHIP_CLASS: Record<StatusChipTone, string> = {
  none: CHIP_TONE_CLASS[STATUS_CHIP_TONE.none],
  saved: CHIP_TONE_CLASS[STATUS_CHIP_TONE.saved],
  changed: CHIP_TONE_CLASS[STATUS_CHIP_TONE.changed],
};

/** «версия 3»: the word the owner reads in the history of a sheet (it was «редакция»). */
export function versionLabel(revision: number): string {
  return `версия ${revision}`;
}

export { formatSignedMoney };

// ── The card on top of a sheet ──────────────────────────────────────────────

/** The rate in force in the month of a sheet, by type (from the rates API): what «Сотрудники» says now. */
export type RatesNow = Record<string, { percent: string; valid_from: string } | null | undefined>;

/**
 * «Ставка: Группа 50%» / «Ставка: Группа 50% · Индивидуально 40%»; null when the sheet has no rate to name.  With `now` (the rate
 * in force for the month) a type whose saved rate differs says so: «Группа 50% (в «Сотрудниках» с октября 45% — пересчитайте)».
 */
export function sheetRateLine(sheet: Pick<PayrollSheet, "lines" | "percents">, now?: RatesNow | null): string | null {
  const percents = sheet.percents ?? {};
  const types = sheetLessonTypes(sheet).filter((type) => percents[type] !== undefined && percents[type] !== null);
  if (types.length === 0) return null;
  const parts = rateParts(types.map((type) => ({ type, percent: percents[type] }))).map((text, index) => {
    const current = now?.[types[index]];
    if (!current || serverPercentHundredths(current.percent) === serverPercentHundredths(percents[types[index]])) return text;
    return isRateFromStart(current.valid_from)
      ? `${text} (в «Сотрудниках» с самого начала ${percentShort(current.percent)} — пересчитайте)`
      : `${text} (в «Сотрудниках» с ${monthGenitive(current.valid_from)} ${percentShort(current.percent)} — пересчитайте)`;
  });
  return `Ставка: ${parts.join(" · ")}`;
}

/** «засчитано 38 посещений» / «без оплаты 92 посещения (начислено 7)»: the unit is a visit (a student at a lesson), not a lesson. */
export function visitsText(count: number, forms: PluralForms = ["посещение", "посещения", "посещений"]): string {
  return `${count} ${pluralRu(count, forms)}`;
}

/** What a part of the line of facts IS (the screen splits the line by this kind, never by the words of the part - they differ by the language of the build). */
export type SheetFactKind = "rate" | "counted" | "unpaid" | "undecided";
export interface SheetFact { kind: SheetFactKind; text: string }

/** The one line under the total: rate · counted · unpaid (accrued), every part with its kind.  Parts with nothing to say are left out. */
export function sheetFacts(sheet: Pick<PayrollSheet, "lines" | "percents" | "counted_total" | "unpaid_total"> & { pay_basis?: PayBasis } & { undecided_total?: number; warnings?: Pick<PayrollSheetWarnings, "unpaid_students"> }, accrued: number, now?: RatesNow | null): SheetFact[] {
  const parts: SheetFact[] = [];
  const rate = sheetRateLine(sheet, now);
  if (rate) parts.push({ kind: "rate", text: rate });
  parts.push({ kind: "counted", text: `засчитано ${visitsText(sheet.counted_total)}` });
  if (sheet.unpaid_total > 0 && !isHeld(sheet)) {
    const students = sheet.warnings?.unpaid_students;
    const who = students ? ` у ${students} ${pluralRu(students, ["ученика", "учеников", "учеников"])}` : "";
    parts.push({ kind: "unpaid", text: `без оплаты ${visitsText(sheet.unpaid_total)}${who}${accrued > 0 ? ` (начислено ${accrued})` : ""}` });
  }
  // re-audit С1: the additional lessons that wait for a decision are the block «Что нужно сделать» (with their number and «Решить»), not a tail of the line of facts
  return parts;
}

/** The texts of the facts, in the order of the line. */
export function sheetFactsParts(sheet: Parameters<typeof sheetFacts>[0], accrued: number, now?: RatesNow | null): string[] {
  return sheetFacts(sheet, accrued, now).map((fact) => fact.text);
}

/** #154 (the month of a teacher): «Не решено: 2 урока» - held additional lessons that wait for «Оплатить / Не оплачивать». */
export function undecidedLessonsText(lessons: number | null | undefined): string | null {
  const n = Math.max(0, Math.floor(Number(lessons) || 0));
  return n > 0 ? `Не решено: ${n} ${pluralRu(n, ["урок", "урока", "уроков"])}` : null;
}

export type SheetCardTone = "preview" | "saved" | "changed" | "dirty";

export interface SheetCardStatus {
  tone: SheetCardTone;
  text: string;
  /** The one main button of the card: «Сохранить» (a calculation not saved yet), «Пересохранить» (the data changed after the saving - Money-1 A1b; a REOPENED month: «Сохранить и закрыть месяц», always); null: none. */
  action: "save" | "recalculate" | null;
}

/**
 * The status under the total of a sheet.  Unsaved «начислить» edits come first (the floating bar saves them); then a
 * calculation not saved yet; then changed data with the difference; then «Сохранено 16.10.2026 в 08:56».
 */
export function sheetCardStatus(input: {
  saved: boolean;
  stale: boolean | null | undefined;
  dirty: boolean;
  updatedAt: string | null | undefined;
  /** What a recalculation would change in the total (the diff); null while it is not known. */
  delta: number | null;
  /** Money-1 A1 (walk of 05.11, round 3): the month of this teacher is REOPENED - the sheet has its button also when nothing changed: the save is what closes the month again. */
  reopened?: boolean;
}): SheetCardStatus {
  if (input.dirty) return { tone: "dirty", text: "Есть несохранённые правки", action: null };
  if (!input.saved) return { tone: "preview", text: "Не сохранено", action: "save" };
  if (input.stale) {
    const text = input.delta === null
      ? "После сохранения изменились данные"
      : input.delta === 0
        ? "После сохранения изменились данные, сумма та же"
        : `Зарплата изменилась на ${formatSignedMoney(input.delta)} — сохраните новую сумму`;
    return { tone: "changed", text, action: "recalculate" };
  }
  const when = formatUtcNaiveAsBusinessDateTime(input.updatedAt);
  const [day, time] = when.split(" ");
  return { tone: "saved", text: day && time ? `Сохранено ${day} · ${time}` : "Сохранено", action: input.reopened ? "recalculate" : null };
}

// ── Warnings ────────────────────────────────────────────────────────────────

export type WarningKey = Exclude<keyof PayrollSheetWarnings, "unpaid_students" | "open_lesson_items" | "unconfirmed_items">;

export interface WarningView {
  key: WarningKey | "undecided" | "changed";
  text: string;
  href: string;
  tone: "warning" | "info";
  /** What the warning means and what to do about it: a tooltip next to the text. */
  hint: string;
  /** Where the link leads, in words: «Посещаемость → Уроки без отметки». */
  target: string;
  /** The button of this item in the block «Что нужно сделать» of the sheet: «Отметить» / «Решить» / «Сохранить новую сумму» (UX pack §5.2-бис). */
  button?: string;
}

/** Where a warning leads: the screen in which the owner can fix what it names. */
export const WARNING_LINKS = {
  unconfirmed_cancellations: "/owner/substitutions",
  open_lessons: "/owner/attendance?tab=open",
  pending_excused: "/owner/attendance?tab=excuses",
  no_fee: pricesBaseOf("/owner/groups"),
  unpaid: "/owner/payments?bucket=debtors",
} as const;

/** The button of an item in the block «Что нужно сделать» of the sheet (UX pack §5.2-бис). */
export const WARNING_BUTTONS = { unconfirmed_cancellations: "Решить", open_lessons: "Отметить", pending_excused: "Решить", no_fee: "Задать цену", unpaid: "Открыть" } as const;

/** The link of a warning in words (a tooltip, a screen reader). */
export const WARNING_TARGETS = {
  unconfirmed_cancellations: "Замены → Ждут решения",
  open_lessons: "Посещаемость → Уроки без отметки",
  pending_excused: "Посещаемость → Пропуски",
  no_fee: "Оплаты → Цены групп",
  unpaid: "Оплаты → Должники",
} as const;

/** Money-1 A6 (П7): the check of the unfinished lessons failed - not «0 уроков без отметки». */
export const OPEN_LESSONS_UNKNOWN_TEXT = "Не удалось проверить уроки без отметки";
export const OPEN_LESSONS_UNKNOWN_HINT = "Не получилось узнать, есть ли в месяце уроки без отметки, поэтому «0» не показываем. Откройте «Посещаемость → Уроки без отметки» и проверьте сами, прежде чем сохранять ведомость: месяц после этого закрывается.";

/** What each warning means; the unpaid one says the lessons are not in the sum and can be added on the sheet. */
export const WARNING_HINTS = {
  unconfirmed_cancellations: "Сообщили, что урока не было, а владелец ещё не решил, чья это вина. Пока отмена не подтверждена, ученикам ничего не меняется и месяц закрыть нельзя. Решите её в «Замены → Ждут решения».",
  open_lessons: "Урок проведён, но посещаемость не закрыта. Пока урок не закрыт, он не попадёт в расчёт. Откройте «Посещаемость → Уроки без отметки» и закройте его.",
  pending_excused: "Уважительная причина ещё не подтверждена: пока ждёт решения, урок засчитывается преподавателю. Подтверждённая причина — урок не засчитывается.",
  no_fee: "У ученика нет цены (ни у его группы, ни индивидуальной), поэтому его уроки не оцениваются. Задайте цену в «Оплаты → Цены групп» или в карточке ученика.",
  unpaid: "Ученики были на уроках, но эти уроки не покрыты оплатой — в сумму не входят. Их можно начислить в ведомости.",
} as const;

/**
 * The warnings of a teacher's month or of a sheet: counts from the server, the words and the links are the screen's.
 * One unit per warning, said right: unclosed LESSONS, VISITS without payment, STUDENTS without a price.  A zero (or a count
 * that was not looked up) shows nothing.  `noFeeHref`: where the price is set when the sheet knows the one group it is missing in.
 */
export function warningViews(counts: PayrollSheetWarnings | PayrollMonthWarnings, options: { noFeeHref?: string; openUnknown?: boolean } = {}): WarningView[] {
  const out: WarningView[] = [];
  const waiting = counts.unconfirmed_cancellations;
  const add = (key: WarningKey, text: string, tone: WarningView["tone"], href: string = WARNING_LINKS[key]) =>
    out.push({ key, text, href, tone, hint: WARNING_HINTS[key], target: WARNING_TARGETS[key], button: WARNING_BUTTONS[key] });
  // LESSON-RULES С8 (Э6): first - it is what holds the closing of the month (the server refuses the save while it stands)
  if (waiting) add("unconfirmed_cancellations", `${waiting} ${pluralRu(waiting, ["отмена ждёт подтверждения", "отмены ждут подтверждения", "отмен ждут подтверждения"])}`, "warning");
  const open = counts.open_lessons;
  // the month overview says so itself; a calculation not saved yet has `null` for a failed check (a saved sheet's null is «not looked up»: the caller passes `openUnknown` only for the first)
  if (("open_lessons_unknown" in counts && counts.open_lessons_unknown === true) || options.openUnknown === true) {
    out.push({ key: "open_lessons", text: OPEN_LESSONS_UNKNOWN_TEXT, href: WARNING_LINKS.open_lessons, tone: "warning", hint: OPEN_LESSONS_UNKNOWN_HINT, target: WARNING_TARGETS.open_lessons, button: WARNING_BUTTONS.open_lessons });
  } else if (open) add("open_lessons", `${open} ${pluralRu(open, ["урок без отметки", "урока без отметки", "уроков без отметки"])}`, "warning");
  const pending = counts.pending_excused;
  if (pending) {
    add("pending_excused", `${pending} ${pluralRu(pending, ["уважительная ждёт решения", "уважительные ждут решения", "уважительных ждут решения"])}`, "warning");
  }
  const noFee = counts.no_fee;
  if (noFee) add("no_fee", `у ${noFee} ${pluralRu(noFee, ["ученика", "учеников", "учеников"])} нет цены`, "warning", options.noFeeHref ?? WARNING_LINKS.no_fee);
  const unpaid = counts.unpaid;
  if (unpaid) add("unpaid", unpaidWarningText(unpaid, counts.unpaid_students), "info");
  return out;
}

/**
 * «9 учеников не оплатили часть уроков · 140 посещений»: says WHO, then how much.  Without the number of students (an older
 * answer) the visits are said alone: «140 посещений без оплаты».
 */
export function unpaidWarningText(visits: number, students?: number | null): string {
  if (!students) return `${visits} ${pluralRu(visits, ["посещение без оплаты", "посещения без оплаты", "посещений без оплаты"])}`;
  return `${students} ${pluralRu(students, ["ученик не оплатил", "ученика не оплатили", "учеников не оплатили"])} часть уроков · ${visitsText(visits)}`;
}

/** What a saved line shows when its price was empty at saving and the recalculation (the diff) has one: membership id -> the fresh price. */
export function freshPricesOf(diff: Pick<PayrollDiff, "lines"> | null | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const line of diff?.lines ?? []) {
    const fresh = line.fresh?.monthly_fee;
    const saved = line.saved?.monthly_fee;
    if (line.status === "changed" && (saved === null || saved === undefined) && typeof fresh === "number") out[line.membership_id] = fresh;
  }
  return out;
}

/** The price page of the one group a sheet lacks a price in; the list of prices when there are several (or none is known). */
export function sheetNoFeeHref(sheet: Pick<PayrollSheet, "lines">): string {
  const groups = new Set<string>();
  for (const line of sheet.lines) {
    if (line.group_id && priceCellView(line).missing) groups.add(line.group_id);
  }
  return groups.size === 1 ? groupPriceHref("/owner/groups", [...groups][0]) : WARNING_LINKS.no_fee;
}

/** «N уроков без преподавателя — не войдут в расчёт»; null when there are none. */
export function lessonsWithoutTeacherText(count: number): string | null {
  if (!count || count < 0) return null;
  return `${count} ${pluralRu(count, ["урок без преподавателя — не войдёт в расчёт", "урока без преподавателя — не войдут в расчёт", "уроков без преподавателя — не войдут в расчёт"])}`;
}

// ── Rates of the teachers (the page «Сотрудники», UX-2) ─────────────────────

/** A rate in force: `valid_from` is the first day of the month it starts in. */
export interface PayrollRateValue {
  percent: string;
  valid_from: string;
  set_by_name?: string | null;
  set_at?: string | null;
}

/** A rate that is already scheduled (starts in a later month). */
export interface PayrollRateNext {
  percent: string;
  valid_from: string;
}

export interface PayrollRateItem {
  teacher_id: string;
  teacher_name: string | null;
  teacher_first_name?: string | null;
  teacher_last_name?: string | null;
  /** The kinds of lessons the teacher teaches: a rate is set for each of them. */
  lesson_types: LessonType[];
  /** Type -> the rate in force in the month asked for; null: none yet. */
  rates: Record<string, PayrollRateValue | null>;
  next?: Record<string, PayrollRateNext | null> | null;
  /** Money-1 A3: only the answer of a change of the rates - the saved sheets of the teacher from the month of the rate that now differ from what was saved (`lib/money-effects.ts`). */
  money_effects?: unknown;
}

export interface PayrollRatesResponse {
  month: string;
  items: PayrollRateItem[];
}

export interface PayrollRatesPutBody {
  /** YYYY-MM: the month the rates start in. */
  valid_from: string;
  percents: Record<string, string>;
  note?: string;
  /** Money-1 V7: `true` - the owner answered the question of `RATE_UNUSUAL` (a rate of 0 or in times) «да, верная». */
  confirm_unusual?: boolean;
}

export interface PayrollRateHistoryItem {
  lesson_type: LessonType;
  percent: string;
  valid_from: string;
  set_by_name?: string | null;
  set_at?: string | null;
  note?: string | null;
}

/** The types of a teacher's rate item in the order of the forms: what he teaches, then any type that has a rate. */
export function rateItemTypes(item: Pick<PayrollRateItem, "lesson_types" | "rates">): LessonType[] {
  const found = new Set<LessonType>((item.lesson_types ?? []).map(normalizeLessonType));
  for (const key of Object.keys(item.rates ?? {})) if (item.rates[key]) found.add(normalizeLessonType(key));
  return [...found].sort(typeOrderCompare);
}

/**
 * The kinds the rate dialog offers: what the teacher teaches, plus any kind that already has a rate; a teacher with no groups
 * yet gets all four (the rate can be set before he is put in a group).
 */
export function rateDialogTypes(item: Pick<PayrollRateItem, "lesson_types" | "rates">): LessonType[] {
  const taught = rateItemTypes(item);
  return taught.length > 0 ? taught : LESSON_TYPES.map((type) => type.key);
}

/** The first month the server knows (its minimum): a rate that starts there has always been in force. */
export const RATE_FROM_START = "2020-01";
export const RATE_FROM_START_LABEL = "С самого начала";

/** A rate (or its history row) that starts in the first month the server knows is «с самого начала», not «с января 2020». */
export function isRateFromStart(validFrom: string | null | undefined): boolean {
  return Boolean(validFrom) && String(validFrom).slice(0, 7) <= RATE_FROM_START;
}

/** «01.11.2026» -> «ноября» (the month a rate starts in, in the genitive: «с ноября 45%»). */
function monthGenitive(validFrom: string): string {
  return formatIsoDateLabel(`${validFrom.slice(0, 7)}-01`, { day: "numeric", month: "long" }).replace(/^\d+\s+/, "");
}

/** «с ноября» / «с самого начала»: where a rate starts, in a line of text. */
export function rateSinceText(validFrom: string): string {
  return isRateFromStart(validFrom) ? "с самого начала" : `с ${monthGenitive(validFrom)}`;
}

/**
 * The line of a teacher's card in «Сотрудники»: «Ставка: Группа 50% · Индивидуально 40%», «Ставка не задана»,
 * «Ставка: Группа 50% · Индивидуально не задана»; a rate that is scheduled adds «(с ноября 45%)».
 */
export function rateItemLine(item: PayrollRateItem): { text: string; missing: boolean } {
  const types = rateItemTypes(item);
  const entries = types.map((type) => ({ type, rate: item.rates?.[type] ?? null, next: item.next?.[type] ?? null }));
  const known = entries.filter((entry) => entry.rate || entry.next);
  if (types.length === 0 || known.length === 0) return { text: "Ставка не задана", missing: true };
  const parts = entries.map((entry) => {
    const label = lessonTypeLabel(entry.type);
    const base = entry.rate ? `${label} ${percentShort(entry.rate.percent)}` : `${label} не задана`;
    if (!entry.next) return base;
    return isRateFromStart(entry.next.valid_from) ? `${base} (с самого начала ${percentShort(entry.next.percent)})` : `${base} (с ${monthGenitive(entry.next.valid_from)} ${percentShort(entry.next.percent)})`;
  });
  return { text: `Ставка: ${parts.join(" · ")}`, missing: entries.some((entry) => !entry.rate && !entry.next) };
}

/** The month a new rate starts in by default: the current one. */
export function defaultRateMonth(today: string): string {
  return monthOfDate(today);
}

/** The teacher has a rate row of ANY kind (in force or scheduled): his first rate is the one that must reach the past. */
export function hasAnyRate(item: Pick<PayrollRateItem, "rates" | "next">): boolean {
  return Object.values(item.rates ?? {}).some(Boolean) || Object.values(item.next ?? {}).some(Boolean);
}

/**
 * The months «Действует с» offers: «С самого начала» on top, half a year back (a rate can be set backwards), the current one,
 * three months ahead; `extra` (the payroll month the owner came from) joins the list when it is not there yet.
 */
export function rateMonthOptions(today: string, extra?: string | null): Array<{ value: string; label: string }> {
  const current = monthOfDate(today);
  const out: Array<{ value: string; label: string }> = [{ value: RATE_FROM_START, label: RATE_FROM_START_LABEL }];
  for (let delta = -6; delta <= 3; delta += 1) {
    const value = shiftMonthKey(current, delta);
    out.push({ value, label: monthTitle(value) });
  }
  if (extra && isMonthParam(extra) && !out.some((option) => option.value === extra)) {
    out.splice(1, 0, { value: extra, label: monthTitle(extra) });
  }
  return out;
}

/**
 * What «Действует с» starts on.  A teacher with no rate at all gets «С самого начала» (the first rate covers the past months, so a
 * past month can be calculated at once).  Otherwise the current month - or the payroll month the owner came from (`?month=`),
 * when the teacher lacks a rate for another kind in it.
 */
export function defaultRateFrom(input: { hasAnyRate: boolean; today: string; month?: string | null }): string {
  if (!input.hasAnyRate) return RATE_FROM_START;
  return input.month && isMonthParam(input.month) ? input.month : defaultRateMonth(input.today);
}

export const RATE_FIRST_NOTE = "Первая ставка действует и для прошлых месяцев";

export const RATE_PAST_NOTE = "Сохранённая зарплата не изменится — у затронутых месяцев появится «Данные изменились».";

/** The rate form: what to send and what is wrong.  Empty with no rate yet = «not set now»; empty with a rate = an error. */
export function checkRateForm(
  types: ReadonlyArray<LessonType>,
  texts: Record<string, string>,
  current: Record<string, string | null | undefined>,
): { percents: Record<string, string>; errors: Record<string, string>; changed: number } {
  const percents: Record<string, string> = {};
  const errors: Record<string, string> = {};
  let changed = 0;
  for (const type of types) {
    const text = (texts[type] ?? "").trim();
    const now = serverPercentHundredths(current[type]);
    if (text === "") {
      if (now !== null) errors[type] = RATE_REQUIRED_TEXT;
      continue;
    }
    const parsed = parsePercent(text);
    if (parsed.value === null) { errors[type] = parsed.error ?? PERCENT_FORMAT_TEXT; continue; }
    percents[type] = parsed.value;
    if (parsed.hundredths !== now) changed += 1;
  }
  return { percents, errors, changed };
}

/** The percents of a PUT: only the types whose value differs from the rate in force (the same value again is no change). */
export function ratePutBody(
  validFrom: string,
  checked: { percents: Record<string, string> },
  current: Record<string, string | null | undefined>,
  note?: string,
): PayrollRatesPutBody {
  const percents: Record<string, string> = {};
  for (const [type, value] of Object.entries(checked.percents)) {
    if (parsePercent(value).hundredths !== serverPercentHundredths(current[type])) percents[type] = value;
  }
  const body: PayrollRatesPutBody = { valid_from: validFrom, percents };
  const cleaned = note ? cleanNote(note) : undefined;
  if (cleaned) body.note = cleaned;
  return body;
}

/** One line of «История ставки»: «Группа 50%» and «с 01.09.2026 · Иванов И. · 16.10.2026». */
export function rateHistoryView(item: PayrollRateHistoryItem): { title: string; detail: string } {
  const from = isRateFromStart(item.valid_from) ? "с самого начала" : `с ${formatUtcNaiveAsBusinessDate(item.valid_from)}`;
  const when = formatUtcNaiveAsBusinessDate(item.set_at);
  return {
    title: `${lessonTypeLabel(item.lesson_type)} ${percentShort(item.percent)}`,
    detail: [from, item.set_by_name, when, item.note].filter(Boolean).join(" · "),
  };
}

// ── Errors and files ────────────────────────────────────────────────────────

export const REVISION_CONFLICT_TEXT = "Ведомость изменил другой пользователь — обновите";
export const FORBIDDEN_TEXT = "Недостаточно прав: зарплату видит только владелец центра.";
export const RATE_REQUIRED_TEXT = "Укажите ставку";

/** What `api()` throws: the status, and `message` / `code` of the server's `detail: {code, message, ...}`. */
export interface PayrollErrorLike {
  status?: number;
  code?: string;
  message?: string;
  /** The server's whole `detail` object: the extra fields of a coded error (`current_revision`, `source_fingerprint`). */
  detail?: unknown;
}

export function isRevisionConflict(error: PayrollErrorLike | null | undefined): boolean {
  return error?.code === "SHEET_REVISION_CONFLICT";
}

/**
 * 409 `RATE_UNUSUAL` (Money-1 V7): a rate of 0 or in times more / less than the one in force - «Вы уверены: ставка «Групповые» 0 % (сейчас 45 %)?».  The RULE lives on the server (LESSONS 104): the front asks only
 * after this answer and shows the server's own `message`.  null when the error is another one.
 */
export function rateUnusualQuestion(error: PayrollErrorLike | null | undefined): string | null {
  if (error?.code !== "RATE_UNUSUAL") return null;
  return (typeof error.message === "string" && error.message.trim()) || "Вы уверены, что ставка верная?";
}

/** The teacher has no rate for a kind of lessons of the sheet: «Не задана ставка преподавателя: укажите её в «Сотрудниках»». */
export function isRateRequired(error: PayrollErrorLike | null | undefined): boolean {
  return error?.code === "RATE_REQUIRED" || error?.code === "PERCENT_REQUIRED";
}

/** 409: the data changed after the preview / the diff the owner looked at; nothing was saved. */
export function isDataChanged(error: PayrollErrorLike | null | undefined): boolean {
  return error?.code === "SHEET_DATA_CHANGED";
}

/** The fresh `source_fingerprint` a `SHEET_DATA_CHANGED` answer carries in `detail`; null when it has none. */
export function freshFingerprintOf(error: PayrollErrorLike | null | undefined): string | null {
  const value = (error?.detail as { source_fingerprint?: unknown } | null | undefined)?.source_fingerprint;
  return typeof value === "string" && value ? value : null;
}

/** `RATE_RECEIVER_NOT_TEACHER` (W1 round 2): a rate goes to a teacher, or to somebody who has led lessons. */
export const RATE_RECEIVER_NOT_TEACHER_TEXT = "Ставку задают только преподавателю. Этот сотрудник не ведёт уроки";

/** 403 and the revision conflict have the owner's own words; every other coded error shows the server's `detail.message`. */
export function payrollErrorText(error: PayrollErrorLike | null | undefined): string {
  if (!error) return "Не удалось выполнить действие";
  if (error.status === 403) return FORBIDDEN_TEXT;
  if (isRevisionConflict(error)) return REVISION_CONFLICT_TEXT;
  if (error.code === "RATE_RECEIVER_NOT_TEACHER") return RATE_RECEIVER_NOT_TEACHER_TEXT;
  if (error.status === 404 && !error.code) return "Ведомость не найдена. Возможно, ссылка устарела.";
  return error.message || "Не удалось выполнить действие";
}

/**
 * The file name of a `Content-Disposition` header: `filename*=UTF-8''…` first, then `filename="…"`.
 * `fallback` when the header is missing or has no usable name.  Path separators and control characters are dropped.
 */
export function filenameFromContentDisposition(header: string | null | undefined, fallback: string): string {
  const clean = (name: string) => name.replace(/[\\/\u0000-\u001f]+/g, "_").trim();
  const text = header ?? "";
  const star = /filename\*\s*=\s*(?:UTF-8|utf-8)''([^;]+)/.exec(text);
  if (star) {
    try {
      const decoded = clean(decodeURIComponent(star[1].trim()));
      if (decoded) return decoded;
    } catch {
      // a broken escape: try the plain name
    }
  }
  const plain = /filename\s*=\s*("([^"]*)"|[^;]+)/.exec(text);
  if (plain) {
    const name = clean((plain[2] ?? plain[1]).trim());
    if (name) return name;
  }
  return fallback;
}

export function sheetFileName(teacherName: string | null | undefined, month: string): string {
  const name = (teacherName ?? "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ").trim().replace(/\s+/g, "_") || "преподаватель";
  return `Зарплата_${name}_${month}.xlsx`;
}

export function monthFileName(month: string): string {
  return `Зарплата_${month}.xlsx`;
}

/** Why a sheet with no lines cannot be saved. */
export const EMPTY_SHEET_REASON = "Нет уроков для расчёта";

export const UNSAVED_TEXT = "В ведомости есть несохранённые правки. Уйти без сохранения?";
