/**
 * TEACHER-PAYROLL step 1 (screens): THE one place where the screen reads the PROFILE of a month - `GET /auth/org/me/payroll/profile?month=YYYY-MM`.  Pure (no React): node:test loads it.
 *
 * The reader keeps a WHITE LIST of fields (LESSONS 95: no student, no price, no debt can reach the screen, whatever the server sends) and throws the rest away; a broken part is dropped, not made up.
 * The screen adds no money and builds no sentence about money (LESSONS 143): sums, `note`, `rule_text`, the reasons of «Не вошли» are the words and the numbers of the server.  The only words the screen
 * builds are the reasons of the difference between «были» and «в расчёте» (`extra[]`, the dictionary below: a code that is not in it is not shown and does not break the screen), the attendance percent
 * of a group (`attended / roster`) and declensions.
 *
 * Contract: artifacts/analysis/TEACHER_PAYROLL_SPEC.md (С2, С4, С5); a real answer: artifacts/money1-stage/.cache/teacher-payroll/b-profile-example.json.
 */
import { formatDayMonthRu } from "./business-time";
import { leftTodayOf, remarksOf, type ProfileRemark } from "./lesson-remarks";
import { pluralRu } from "./plural";
import { tidyMoneyText, moneyUnitTail } from "./money-format";
import { MONTH_KEY, stateOf, wholeOrNull, type MyMonthState } from "./my-payroll";
import { monthHeading } from "./payroll";
import { payoutMethodLabel } from "./payroll-logica";

export type NoTotalReason = "no_rate" | "not_saved";

export interface ProfileUnit {
  /** «За ученика на уроке» / «За урок» - the server's label. */
  label: string;
  min: number;
  max: number;
  /** ALGO-64: the hint of the unit in the mode «от цены группы» (the server's words); null - the hint stays the rule of the profile. */
  hint: string | null;
}

/** One reason of the difference between «были» and «в расчёте»: the server's code and how many. */
export interface LessonExtra {
  kind: string;
  count: number;
}

export interface ProfileLesson {
  date: string;
  start: string | null;
  end: string | null;
  lessonId: string;
  oneOff: boolean;
  present: number;
  roster: number;
  counted: number;
  extra: LessonExtra[];
  /** null: a frozen line without a price of the lesson - the cell says «—». */
  amount: number | null;
  /** Step 2: may the teacher write a remark about this lesson (the server's `can_remark`); when not, `remarkBlockedText` is the server's phrase. */
  canRemark: boolean;
  remarkBlockedText: string | null;
}

export interface ProfileGroup {
  /** Step 2: the key of the lesson of a remark is group + date + lesson; "" when the answer has no `group_id` (the lessons of such a group cannot be chosen for a remark). */
  groupId: string;
  name: string;
  kind: string;
  kindLabel: string;
  /** The lesson of ANOTHER group that the teacher led (a substitution). */
  substitution: boolean;
  lessonsCount: number;
  attended: number;
  roster: number;
  total: number;
  unit: ProfileUnit | null;
  lessons: ProfileLesson[];
}

export interface NotCountedLesson {
  date: string;
  start: string | null;
  end: string | null;
  lessonId: string;
  groupId: string;
  groupName: string;
  /** The kind of the group, as in `groups[]` (the server's С-1): the name of the row is told by `groupTitle`; an answer without the fields gives `group` and "" - the name as it is. */
  kind: string;
  kindLabel: string;
  reasonCode: string;
  reasonText: string;
  nextText: string | null;
  canMark: boolean;
  canRemark: boolean;
  remarkBlockedText: string | null;
}

/** LEDGER-FREEZE (part Д п.6, contract): the lessons of a NEW weekly lesson whose pay waits for the owner (the unit is LESSONS, as in the refusal of the sheet); every row is a lesson with its number of students. */
export interface WaitingOwner {
  lessons: number;
  pairs: number;
  /** The heading in the words of the server («Ждут решения владельца · 1»). */
  text: string;
  items: Array<{ date: string; group: string; students: number; /** the server's row («ср 18.11 · 5А · 2 ученика») when it sends one */ text: string | null }>;
}

export interface ProfilePayout {
  date: string;
  amount: number;
  method: string;
}

export interface MyPayrollProfile {
  month: string;
  title: string;
  state: MyMonthState;
  preliminary: boolean;
  /** The words of the server about the state («Предварительно: …», «Сумма появится, когда владелец задаст ставку», «Учёт в центре ещё не вёлся»). */
  text: string | null;
  /** UZ-С4: the line under the numbers of a month that is not saved - the server sends it ready (the text without the lead «Предварительно:», which the chip says); the screen never cuts the text. */
  summaryLine: string | null;
  payBasis: string;
  ruleText: string;
  total: number | null;
  noTotalReason: NoTotalReason | null;
  lessonsHeld: number;
  lessonsInPay: number | null;
  notCountedCount: number;
  /** Only when there is a sheet; null otherwise. */
  paid: number | null;
  balance: number | null;
  advanceTaken: number | null;
  note: string | null;
  groups: ProfileGroup[];
  /** null: the block is not built (an old month); [] and null are both «no block». */
  notCounted: NotCountedLesson[] | null;
  /** null while the server does not send the block (nothing waits, or an older server): the screen shows nothing. */
  waitingOwner: WaitingOwner | null;
  payouts: ProfilePayout[];
  /** Step 2: the teacher's own remarks of the month (all states); always a list, also for a month with no sum. */
  remarks: ProfileRemark[];
  /** Step 2: how many remarks he may still send today; null: the server did not say. */
  remarksLeftToday: number | null;
}

const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const words = (value: unknown): string | null => (typeof value === "string" && value.trim() ? tidyMoneyText(value.trim()) : null);
const plain = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const count = (value: unknown): number => Math.max(0, wholeOrNull(value) ?? 0);
const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function unitOf(value: unknown): ProfileUnit | null {
  const raw = record(value);
  const label = plain(raw?.label);
  const min = wholeOrNull(raw?.min);
  const max = wholeOrNull(raw?.max);
  return label && min !== null && max !== null ? { label, min, max, hint: plain(raw?.hint) } : null;
}

function lessonOf(value: unknown): ProfileLesson | null {
  const raw = record(value);
  const date = plain(raw?.date);
  if (!raw || !date || !ISO_DAY.test(date)) return null;
  const extra = list(raw.extra).flatMap((item): LessonExtra[] => {
    const entry = record(item);
    const kind = plain(entry?.kind);
    return kind ? [{ kind, count: count(entry?.count) }] : [];
  });
  return {
    date, start: plain(raw.start), end: plain(raw.end), lessonId: plain(raw.lesson_id) ?? "", oneOff: raw.one_off === true,
    present: count(raw.present), roster: count(raw.roster), counted: count(raw.counted), extra, amount: wholeOrNull(raw.amount),
    canRemark: raw.can_remark === true, remarkBlockedText: plain(raw.remark_blocked_text),
  };
}

function groupOf(value: unknown): ProfileGroup | null {
  const raw = record(value);
  const name = plain(raw?.name);
  if (!raw || !name) return null;
  return {
    groupId: plain(raw.group_id) ?? "", name, kind: plain(raw.kind) ?? "group", kindLabel: plain(raw.kind_label) ?? "", substitution: raw.substitution === true,
    lessonsCount: count(raw.lessons_count), attended: count(raw.attended), roster: count(raw.roster), total: wholeOrNull(raw.total) ?? 0, unit: unitOf(raw.unit),
    lessons: list(raw.lessons).flatMap((item) => lessonOf(item) ?? []),
  };
}

function notCountedOf(value: unknown): NotCountedLesson | null {
  const raw = record(value);
  const date = plain(raw?.date);
  const reasonText = words(raw?.reason_text);
  if (!raw || !date || !ISO_DAY.test(date) || !reasonText) return null;
  return {
    date, start: plain(raw.start), end: plain(raw.end), lessonId: plain(raw.lesson_id) ?? "", groupId: plain(raw.group_id) ?? "", groupName: plain(raw.group_name) ?? "", kind: plain(raw.kind) ?? "group", kindLabel: plain(raw.kind_label) ?? "",
    reasonCode: plain(raw.reason_code) ?? "", reasonText, nextText: words(raw.next_text), canMark: raw.can_mark === true,
    canRemark: raw.can_remark === true, remarkBlockedText: plain(raw.remark_blocked_text),
  };
}

function payoutOf(value: unknown): ProfilePayout | null {
  const raw = record(value);
  const date = plain(raw?.date);
  const amount = wholeOrNull(raw?.amount);
  return raw && date && ISO_DAY.test(date) && amount !== null ? { date, amount, method: plain(raw.method) ?? "" } : null;
}

/**
 * The profile of the answer; null when it is not a profile at all (no month or no known state): the screen shows a failure, never an invented month.
 * A group or a lesson that is broken is dropped (the rest stays); `balance`, `paid`, `total` keep `null` as «no value» - never 0.
 */
function waitingOwnerOf(value: unknown): WaitingOwner | null {
  const raw = record(value);
  const text = plain(raw?.text);
  if (!raw || !text) return null;
  const items = list(raw.items).flatMap((entry) => {
    const row = record(entry);
    const date = plain(row?.date);
    return row && date ? [{ date, group: plain(row.group) ?? "", students: count(row.students), text: words(row.text) }] : [];
  });
  return { lessons: count(raw.lessons), pairs: count(raw.pairs), text, items };
}

export function normalizeProfile(raw: unknown): MyPayrollProfile | null {
  const item = record(raw);
  const month = plain(item?.month);
  const state = stateOf(item?.state);
  if (!item || !month || !MONTH_KEY.test(month) || !state) return null;
  const reason = plain(item.no_total_reason);
  const notCounted = Array.isArray(item.not_counted) ? item.not_counted.flatMap((entry) => notCountedOf(entry) ?? []) : null;
  return {
    month, title: plain(item.title) ?? monthHeading(month), state, preliminary: item.preliminary === true, text: words(item.text), summaryLine: words(item.summary_line),
    payBasis: plain(item.pay_basis) ?? "", ruleText: words(item.rule_text) ?? "", total: wholeOrNull(item.total), noTotalReason: reason === "no_rate" || reason === "not_saved" ? reason : null,
    lessonsHeld: count(item.lessons_held), lessonsInPay: wholeOrNull(item.lessons_in_pay), notCountedCount: count(item.not_counted_count),
    paid: wholeOrNull(item.paid), balance: wholeOrNull(item.balance), advanceTaken: wholeOrNull(item.advance_taken), note: words(item.note),
    groups: list(item.groups).flatMap((entry) => groupOf(entry) ?? []), notCounted, waitingOwner: waitingOwnerOf(item.waiting_owner ?? item.waitingOwner),
    payouts: list(item.payouts).flatMap((entry) => payoutOf(entry) ?? []).sort((a, b) => a.date.localeCompare(b.date)),
    remarks: remarksOf(item.remarks), remarksLeftToday: leftTodayOf(item.remarks_left_today),
  };
}

// ── the words the screen builds ────────────────────────────────────────────────────────────────────

/**
 * The reasons of the difference between «были» and «в расчёте» - the ONE dictionary of the screen (spec С5): `unexcused` (+: absent with no reason, counted), `excuse_pending` (+: an excuse waits for the
 * centre, counted for now), `unpaid` (−: was there, the lesson is not paid, not counted - the basis «по оплаченным»), `not_in_calc` (−: was there, but on a pause or not in the group that day).
 * A code that is not here is not shown (the server may add one before the screen knows it) and breaks nothing.
 */
export const EXTRA_WORDS: Readonly<Record<string, (count: number) => string>> = {
  unexcused: (n) => `+${n} ${pluralRu(n, ["пропуск", "пропуска", "пропусков"])} без причины`,
  excuse_pending: (n) => `+${n} ${pluralRu(n, ["пропуск ждёт", "пропуска ждут", "пропусков ждут"])} решения`,
  unpaid: (n) => (n === 1 ? "1 не оплачен" : `${n} не оплачено`),
  not_in_calc: (n) => `${n} вне расчёта`,
};

/** «+1 пропуск без причины, 1 не оплачен» - the known reasons in the order of the server, through a comma; "" when there is nothing to say. */
export function extraText(extra: ReadonlyArray<LessonExtra>): string {
  return extra.flatMap((part) => (part.count > 0 && EXTRA_WORDS[part.kind] ? [EXTRA_WORDS[part.kind](part.count)] : [])).join(", ");
}

/** The attendance of a group in whole percent (`attended / roster`); null when nobody was on the list. */
export const attendancePercent = (group: Pick<ProfileGroup, "attended" | "roster">): number | null => (group.roster > 0 ? Math.round((group.attended / group.roster) * 100) : null);

/** The name of a group on its row: an individual group says so («Индивидуально: Азизов») unless the server's name already does («Математика 7 · индивидуально»). */
export function groupTitle(group: Pick<ProfileGroup, "name" | "kind" | "kindLabel">): string {
  if (group.kind !== "individual" || !group.kindLabel) return group.name;
  return group.name.toLocaleLowerCase("ru-RU").includes(group.kindLabel.toLocaleLowerCase("ru-RU")) ? group.name : `${group.kindLabel}: ${group.name}`;
}

/**
 * The unit of the calculation under the group row: «За ученика на уроке — 18 750 сум»; different prices in one group - «… — от 12 500 до 18 750 сум»; none - no line.  The label and the numbers are the
 * server's; `format` is the money format of the screen («18 750 сум»).
 */
export function unitLine(unit: ProfileUnit | null, format: (value: number) => string): string | null {
  if (!unit) return null;
  if (unit.min === unit.max) return `${unit.label} — ${format(unit.max)}`;
  return `${unit.label} — от ${format(unit.min).replace(moneyUnitTail("\\s*"), "")} до ${format(unit.max)}`;
}

const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];

/** «пн, 30.11 · 17:00» (the weekday of the date as it is, the time of the start when there is one). */
export function lessonStamp(date: string, start: string | null): string {
  const [year, month, day] = date.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday}, ${formatDayMonthRu(date)}${start ? ` · ${start}` : ""}`;
}

/** The lessons of a day, newest first (the order of the mock); the time of the start breaks a tie. */
export const newestFirst = <T extends { date: string; start: string | null }>(items: ReadonlyArray<T>): T[] =>
  [...items].sort((a, b) => b.date.localeCompare(a.date) || (b.start ?? "").localeCompare(a.start ?? ""));

/** The way a payout is told: the server's method in the words of the payroll dictionary. */
export const payoutWords = (method: string): string => payoutMethodLabel(method);

/** The chip of the title: «Сохранена» (done), «Предварительно» (a state, not a task - never amber); a month with no sum has none. */
export function profileChip(profile: Pick<MyPayrollProfile, "state" | "preliminary" | "total">): { label: string; tone: "ok" | "info" } | null {
  if (profile.total === null) return null;
  if (profile.state === "saved") return { label: "Сохранена", tone: "ok" };
  return profile.preliminary ? { label: "Предварительно", tone: "info" } : null;
}

/** The line under the numbers of a month that is not saved: the server's `note` (with the numbers of what can change); without it the state's own words, minus the chip's word. */
export function summaryLine(profile: Pick<MyPayrollProfile, "state" | "note" | "text" | "summaryLine">): string | null {
  if (profile.state === "saved") return null;
  if (profile.note) return profile.note;
  return profile.summaryLine || profile.text || null;          // UZ-С4: the line of the server; its own text only when an answer has no line
}

/** What stands in place of the groups: a month with no lesson, no row of «Не вошли», no payout - and no sum (a saved sheet with money and no lines still shows its sum). */
export const hasNothing = (profile: Pick<MyPayrollProfile, "groups" | "notCounted" | "payouts" | "total">): boolean =>
  profile.total === 0 && profile.groups.length === 0 && (profile.notCounted?.length ?? 0) === 0 && profile.payouts.length === 0;
