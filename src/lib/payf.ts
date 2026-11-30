/**
 * PAY-F: the words and the small rules of the four parts (spec `artifacts/payf/PAY_F_SPEC.md`).  No React, no fetch: pure functions, tested by `tests/payf.test.cjs`.
 *
 *  1. the forecast of a package «хватит до ~ДД.ММ (по расписанию)»;
 *  2. «Выходной день центра» (the types of the day off and the words of its dialog);
 *  3. the kind of a cancellation («По вине центра» / «Праздник, выходной») and the deduction «−46 000 сум: урок 21.10 отменён центром»;
 *  4. the names of the ways to count a payment live in ONE dictionary: `PAYMENT_MODELS` in `payments.ts`.
 */
import type { MembershipPaymentRow } from "./payments";
import { daysBetweenInclusive, formatDateRu, formatDayMonthRu, formatLessonWhen } from "./business-time";
import { formatMoney } from "./money-format";
import { reasonProblemFor } from "./reason-rules";

const MINUS = "−";

const money = (amount: number): string => formatMoney(Math.round(amount));

// ── 1. The forecast of a package ────────────────────────────────────────────

/** Nothing is left of the package. */
export const PACKAGE_OVER_TEXT = "пакет закончился";

/** The schedule does not reach far enough to name the day (a long package of rare lessons). */
export const FORECAST_UNAVAILABLE_TEXT = "прогноз недоступен";

/** The forecast is a promise of the schedule, not of the money. */
export const FORECAST_NOTE = "по расписанию";

/**
 * «хватит до ~30.10 (по расписанию)» for a package that still has lessons, «пакет закончился» when none is left, "" otherwise (a monthly mode, no schedule far enough,
 * a membership that is not in the group).  The day is the server's `paid_through_forecast`; the receipt and the statement never show it (they state facts).
 */
export function forecastText(row: Pick<MembershipPaymentRow, "period_mode" | "lessons_left" | "paid_through_forecast">): string {
  if (row.period_mode !== "lessons") return "";
  if (row.lessons_left === 0) return PACKAGE_OVER_TEXT;
  const day = formatDayMonthRu(row.paid_through_forecast);
  if (day) return `хватит до ~${day} (${FORECAST_NOTE})`;
  // the server sent the field and it is empty (the schedule does not reach the end of the package): say so; an older server has no field at all
  return row.paid_through_forecast === null && (row.lessons_left ?? 0) > 0 ? FORECAST_UNAVAILABLE_TEXT : "";
}

// ── 3. The kind of a cancellation and the deduction ─────────────────────────

/** What a PERSON may send (a body of a request): the server refuses `unconfirmed` with 422 - it writes it itself. */
export type CancellationKind = "centre" | "holiday";
/** What the SERVER answers (lists, panels, journal): `unconfirmed` = «ждёт подтверждения» (a past lesson cancelled by a role without the money right; LESSON-RULES). */
export type StoredCancellationKind = CancellationKind | "unconfirmed";

/** The question over the two ways to cancel (UX pack №5): who bears the cost of the lesson that did not take place. */
export const CANCELLATION_KIND_LEGEND = "Вид отмены";
/** Said ONCE under both choices (re-audit С3): the pay of the teacher is the same in either. */
export const CANCELLATION_TEACHER_LINE = "Преподавателю: урок не входит в зарплату";

/** The line under «По вине центра» while the server's sentence has not come (or was refused): no sum and no promise (G3M Ф5). */
export const CANCELLATION_CENTRE_NEUTRAL = "Ученикам: влияние на оплату уточняется";
/** The «?» of «Вид отмены» (owner's question 14.11): the difference and the link with the day off of the centre. */
export const CANCELLATION_KIND_HELP = "По вине центра — ученикам перерасчёт. Праздник, выходной — без перерасчёта, для одного урока. Если не работает весь центр — отметьте «Выходной день центра», уроки этого дня отменятся сами.";
/**
 * The choice in the dialog of a cancellation (UX pack №5): the centre's fault is the default, a holiday is nobody's.  Under EACH option stands what it does to the money (the words of
 * the dictionary: «перерасчёт» for the student, «не входит в зарплату» for the teacher), so nothing has to be guessed before the button.  Checked against the server (`lesson_cancel._kind_for`,
 * `payments_service`): «по вине центра» lowers the debt AT ONCE only when the centre switched «Уменьшать долг сразу» on (the setting of «Оплаты»), a holiday never; a
 * lesson that did not take place is not paid to the teacher in either case.  The server has no preview of the cancellation with numbers (`reconcile/cancel` has no dry run) - the sums are not told.
 */
export const CANCELLATION_KINDS: ReadonlyArray<{ key: CancellationKind; label: string; students: string; teacher: string }> = [
  { key: "centre", label: "По вине центра", students: CANCELLATION_CENTRE_NEUTRAL, teacher: "Преподавателю: урок не входит в зарплату" },
  { key: "holiday", label: "Праздник, выходной", students: "Ученикам: без перерасчёта", teacher: "Преподавателю: урок не входит в зарплату" },
];
export const DEFAULT_CANCELLATION_KIND: CancellationKind = "centre";

/** The part of the body of a cancellation that carries the kind: only with the money right (Г-16: the server answers 403 `MONEY_RIGHT_REQUIRED` to «Праздник, выходной» without it; its default is «по вине центра»). */
export function cancellationKindBody(kind: CancellationKind, canChoose: boolean): { cancellationKind?: CancellationKind } {
  return canChoose ? { cancellationKind: kind } : {};
}

/** DAYOFF-2А Э3: the sheet of a lesson cancelled by a LIVE day off - how it comes back (the lessons to come only; the link is for the money right). */
export const DAY_OFF_RETURN_HOW = "Чтобы вернуть урок, отмените выходной — вернутся все его будущие уроки.";
export const DAY_OFF_LINK_LABEL = "Открыть выходные дни";
/** Where the days off of the centre are given and cancelled: the owner's settings, the administrator's own settings page. */
export function daysOffPathFor(user: { org_role?: string | null; role?: string | null } | null | undefined): string {
  return user?.org_role === "owner" || user?.role === "owner" ? "/owner/settings?section=days_off" : "/admin/settings";
}

export const CHANGE_KIND_LABEL = "Изменить причину отмены";
export const CHANGE_KIND_BUTTON = "Сохранить причину";

/** LESSON-RULES: a cancellation that WAITS for the owner (`unconfirmed`): its words everywhere are «Отмена ждёт подтверждения» and its action is «Решить» (the window of «Замены»), never «Изменить причину отмены». */
export const WAITING_CANCEL_LABEL = "Отмена ждёт подтверждения";
export const DECIDE_WAITING_LABEL = "Решить";
export function isWaitingKind(kind: string | null | undefined): boolean {
  return kind === "unconfirmed";
}

/** The «Изменить причину отмены» action exists for a lesson cancelled with a kind of its own (not by a day off, not an old cancellation or a move). */
export function canChangeKind(canChoose: boolean, kind: string | null | undefined): kind is CancellationKind {
  return canChoose && (kind === "centre" || kind === "holiday");
}

/** One deduction as the server sends it (`text` is the server's own sentence). */
export interface RecalcLine {
  lesson_date: string;
  lesson_id: string;
  amount: number;
  text: string;
}

export const RECALC_HEADING = "Перерасчёт за уроки, отменённые центром";

/** The quiet line under the title of a statement row (the title already names the lesson): «−46 000 сум». */
export function recalcAmountText(line: Pick<RecalcLine, "amount">): string {
  return `${MINUS}${money(line.amount)}`;
}

/** «−46 000 сум: урок 21.10 отменён центром» (the server's words; built here only for a line that came without a text). */
export function recalcText(line: Pick<RecalcLine, "amount" | "lesson_date"> & { text?: string | null }): string {
  return line.text || `${MINUS}${money(line.amount)}: урок ${formatDayMonthRu(line.lesson_date)} отменён центром`;
}

/** The lines to show (the sum is the total the payment is smaller by); nothing when the server sent none (an older server). */
export function recalcLines(lines: ReadonlyArray<RecalcLine> | null | undefined): { texts: string[]; total: number } {
  const list = lines ?? [];
  return { texts: list.map(recalcText), total: list.reduce((all, line) => all + (Number(line.amount) || 0), 0) };
}

// ── 2. «Выходной день центра» ────────────────────────────────────────────────

export const DAY_OFF_MAX_DAYS = 14;

export interface DayOffLesson {
  groupId: string;
  groupName: string;
  lessonId: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  /** Why a lesson is not cancelled / not given back. */
  reason: string | null;
  /** The reason of a lesson that stays cancelled after «Отменить выходной» as a code (`KEPT_*`): the screen groups by it, never by the words of `reason`. */
  code?: DayOffKeptCode | DayOffBlockedCode | null;
}

/** `kept[].code` of the server: why a lesson stays cancelled after «Отменить выходной» (`waiting_again`: it is back in «Ждут решения», so it is NOT «останется отменённым»). */
export type DayOffKeptCode = "waiting_again" | "other_day_off" | "started" | "not_restorable" | "period_closed" | "centre_back";

/** `keptWaiting[].code` of the server: a waiting cancellation of a ONE-OFF lesson (a make-up, an extra one) is not turned into a holiday - it keeps waiting for the owner's decision; its reason is the server's sentence. (Not in `blocked` any more.) */
export type DayOffBlockedCode = "one_off_waiting";

export interface DayOffPlan {
  dateFrom: string;
  dateTo: string;
  cancellable: DayOffLesson[];
  blocked: DayOffLesson[];
  /** Cancelled by hand «по вине центра» on these dates: they would be turned into holidays. */
  convertible?: DayOffLesson[];
  /** DAYOFF-1: cancelled «по вине центра» and confirmed: the lesson stays as it is (the day off does not touch it). */
  keptCentre?: DayOffLesson[];
  /** DAYOFF-1 FIX1 СФ5: a waiting cancellation of a ONE-OFF lesson: it is already cancelled and stays waiting for the owner's decision; it is NOT «не будут отменены». */
  keptWaiting?: DayOffLesson[];
  alreadyCancelled: number;
  groups: number;
  /** Exam-service did not answer: the lessons after the first one are not checked (listed as «сервис экзаменов недоступен»). */
  examServiceDown?: boolean;
  /** The server's sentence over the list: «Будут отменены 4 урока в 4 группах» / «Новых отмен не будет» / «Уроков для отмены нет». */
  title: string;
  /** «Замены на отменяемых уроках снимутся и при отмене выходного не вернутся: N (…)»; `null` when no lesson has a substitute. */
  substitutesNote?: string | null;
  /** «Экзамены, снятые с уроков, при отмене выходного не вернутся — назначьте заново» (the server's words). */
  examsNote?: string;
  /** DAYOFF-1: what the day off means for the money of the students / for the payroll of the teachers - the server's own sentences, said only to a role that has the money right; absent or empty: the screen says nothing about it (LESSONS 204). */
  moneyText?: string;
  payrollText?: string;
}

export interface DayOffOut {
  id: string;
  dateFrom: string;
  dateTo: string;
  reason: string;
  createdAt: string | null;
  createdByName: string | null;
  voidedAt: string | null;
  active: boolean;
  /** W1 S10: the exam-service stopped the apply - some lessons still wait for «Продолжить» (kept on the server, so it survives a reload). */
  incomplete?: boolean;
}

export interface DayOffApplied {
  dayOff: DayOffOut;
  cancelled: DayOffLesson[];
  blocked: DayOffLesson[];
  /** «отмена переведена в праздник» */
  converted?: DayOffLesson[];
  /** DAYOFF-1 FIX1 СФ5: waiting one-off cancellations that stayed waiting (the result has no `keptCentre` / `moneyText` / `payrollText`: the preview says them). */
  keptWaiting?: DayOffLesson[];
  alreadyCancelled: number;
  /** false: exam-service stopped the loop; «Продолжить» (`apply`) finishes it. */
  complete?: boolean;
  /** The server's sum: «Выходной назначен: отменено уроков 2, отмена переведена в праздник: 2, не отменены 1.» */
  summary: string;
}

export interface DayOffVoided {
  dayOff: DayOffOut;
  restored: DayOffLesson[];
  kept: DayOffLesson[];
  dryRun: boolean;
  /** The server's sum («Вернём в расписание: 2 урока; снова будут ждать решения: 1 урок; останутся отменёнными: 1 урок» / «Выходной отменён. В расписание вернулось: …»). */
  summary: string;
  examsNote?: string;
  /** W1: `SUBSTITUTE_NOT_RESTORED` - a lesson that came back WITHOUT the substitute the day off had taken off it (the administrator assigns again). */
  warnings?: DayOffWarning[];
}

/** `SUBSTITUTE_NOT_RESTORED` (W1 round 2: with the start time; the line is built from the fields, `message` stays for the journal and the API). */
export interface DayOffWarning {
  code: string;
  message: string;
  groupId?: string;
  groupName?: string | null;
  lessonId?: string;
  date?: string;
  startTime?: string | null;
  endTime?: string | null;
  substituteName?: string | null;
}

/** Said in the dialogs of a day off when the server did not send its own sentence. */
/** DAYOFF-1 / LESSONS 143, 204: the sentences of the dialog about the money and about the payroll are the server's (`moneyText`, `payrollText`), each on its own line, and nothing else; no field - no line (ЭФ3). */
export function dayOffMoneyLines(plan: Pick<DayOffPlan, "moneyText" | "payrollText">): string[] {
  return [plan.moneyText, plan.payrollText].map((part) => (part ?? "").trim()).filter(Boolean);
}
export const EXAMS_NOTE = "Экзамены, снятые с уроков, при отмене выходного не вернутся — назначьте заново";
/**
 * «Отменить выходной»: the server does not know whether the day off took exams off the lessons, so the sentence is conditional - and shown only when some lessons come back (rule 48).
 */
export const VOID_EXAMS_NOTE = "Если с этих уроков снимались экзамены — назначьте их заново";
/** The title of the block (and of the notice after the action) of the lessons that come back WITHOUT their substitute; the lines under it do not repeat it. */
export const NOT_RESTORED_TITLE = "Замена не вернётся — назначьте заново";
/** A long list shows this many lessons first, then «Показать все N». */
export const DAY_OFF_LIST_PREVIEW = 5;
/** DAYOFF-2А Э5: the notice after a day off was given names the first three lessons that were NOT cancelled; «Показать все N» opens the rest. */
export const DAY_OFF_NOTICE_PREVIEW = 3;
export interface DayOffForDate {
  dayOff: DayOffOut | null;
}

export interface DayOffForm {
  dateFrom: string;
  dateTo: string;
  reason: string;
}

/** What is wrong with the DATES of a day off (the dry run asks no reason), or null. */
export function dayOffDatesError(form: Pick<DayOffForm, "dateFrom" | "dateTo">): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.dateFrom)) return "Укажите дату";
  if (form.dateTo && !/^\d{4}-\d{2}-\d{2}$/.test(form.dateTo)) return "Укажите дату окончания";
  const to = form.dateTo || form.dateFrom;
  if (to < form.dateFrom) return "Конец выходного раньше его начала";
  if (daysBetweenInclusive(form.dateFrom, to) > DAY_OFF_MAX_DAYS) return `Выходной — не больше ${DAY_OFF_MAX_DAYS} дней подряд`;
  return null;
}

/** What is wrong with the form of a day off, or null.  The server checks the same (3 characters, up to 14 days). */
export function dayOffError(form: DayOffForm): string | null {
  return dayOffDatesError(form) ?? reasonProblemFor("dayOff", form.reason);
}

/** The body of the dry run: the dates only, so typing the reason does not ask the server again. */
export function dayOffPreviewBody(form: Pick<DayOffForm, "dateFrom" | "dateTo">): { dateFrom: string; dateTo: string } {
  return { dateFrom: form.dateFrom, dateTo: form.dateTo || form.dateFrom };
}

/** The body of the request: a single date has the same end. */
export function dayOffBody(form: DayOffForm): { dateFrom: string; dateTo: string; reason: string } {
  return { dateFrom: form.dateFrom, dateTo: form.dateTo || form.dateFrom, reason: form.reason.trim().replace(/\s+/g, " ") };
}

/** «21.10.2026» or «21.10.2026–23.10.2026» (re-audit Н3 / С14: a record keeps the year). */
export function dayOffSpan(day: Pick<DayOffOut, "dateFrom" | "dateTo">): string {
  return day.dateFrom === day.dateTo ? formatDateRu(day.dateFrom) : `${formatDateRu(day.dateFrom)}–${formatDateRu(day.dateTo)}`;
}

/** The warning when a lesson is created on a day off of the centre (a warning, never a block). */
export function dayOffWarning(day: Pick<DayOffOut, "reason"> | null | undefined): string | null {
  return day ? `Это выходной день центра («${day.reason}»). Урок всё равно можно добавить.` : null;
}

/**
 * The days off of the journal in three lists (ЭФ4): the live ones (today and later, by date), the ones that have PASSED but are still live for the server (`active`, the date is gone: it can be cancelled on request),
 * and the cancelled ones (`!active`); the last two newest first.
 */
export function splitDaysOff<T extends Pick<DayOffOut, "dateFrom" | "dateTo" | "active">>(days: ReadonlyArray<T>, today: string): { current: T[]; past: T[]; cancelled: T[] } {
  const newestFirst = (a: T, b: T) => b.dateFrom.localeCompare(a.dateFrom);
  const current = days.filter((day) => day.active && day.dateTo >= today).sort((a, b) => a.dateFrom.localeCompare(b.dateFrom));
  const past = days.filter((day) => day.active && day.dateTo < today).sort(newestFirst);
  const cancelled = days.filter((day) => !day.active).sort(newestFirst);
  return { current, past, cancelled };
}

/** «Хайит · 21.10»: the reason and the span; the state («отменён», «прошёл») is said by the section of the list (`splitDaysOff`), not by the line. */
export function dayOffLine(day: DayOffOut): string {
  return `${day.reason} · ${dayOffSpan(day)}`;
}

/** «ср, 21 октября · 10:00–11:00 · Группа 5» (+ « — идёт экзамен» for a lesson that is not cancelled): the ONE line of a lesson in every list of the two day-off windows (rule 48; re-audit С14: the one date utility). */
export function dayOffLessonLine(lesson: DayOffLesson): string {
  const { head, reason } = dayOffLessonParts(lesson);
  return `${head}${reason ? ` — ${reason}` : ""}`;
}

/** DAYOFF-1 ЭФ2: the line of a lesson in two parts - «дата · время · группа» and the reason (the server's sentence, or the short form by its code) - so a list can put the reason under the head, not into one wall of text. */
export function dayOffLessonParts(lesson: DayOffLesson): { head: string; reason: string | null } {
  const head = [formatLessonWhen({ date: lesson.date, startTime: lesson.startTime, endTime: lesson.endTime }), lesson.groupName].filter(Boolean).join(" · ");
  return { head, reason: lesson.reason ? lesson.reason : null };
}

/** By date, then by the start of the lesson, then by the group; a new array. */
export function sortDayOffLessons<T extends Pick<DayOffLesson, "date" | "startTime" | "groupName">>(lessons: readonly T[]): T[] {
  return [...lessons].sort((a, b) => a.date.localeCompare(b.date) || (a.startTime ?? "").localeCompare(b.startTime ?? "") || (a.groupName ?? "").localeCompare(b.groupName ?? "", "ru"));
}

/** What a lesson kept cancelled says about itself, by the CODE of the server, in the singular and the plural («1 урок уже начался» / «2 урока уже начались»).  `not_restorable` has no entry: its reason differs per lesson, the server's sentence is shown as it is. */
const KEPT_SHORT: Partial<Record<DayOffKeptCode | DayOffBlockedCode, { one: string; many: string }>> = {
  started: { one: "уже начался", many: "уже начались" },
  other_day_off: { one: "входит в другой выходной", many: "входят в другой выходной" },
};

/** The reason of a lesson that stays cancelled, put shortly by its code; the server's own sentence for a code without a short form; `null` when there is nothing to add to «Останутся отменёнными». */
export function keptReasonShort(lesson: Pick<DayOffLesson, "reason" | "code">, plural = false): string | null {
  const known = lesson.code ? KEPT_SHORT[lesson.code] : undefined;
  if (known) return plural ? known.many : known.one;
  return (lesson.reason ?? "").trim() || null;
}

export const KEPT_TITLE = "Останутся отменёнными";
/** The block of the window «Назначить выходной» with the lessons cancelled «по вине центра» and confirmed: the day off does not touch them (the words about the money are the server's `moneyText`). */
export const KEPT_CENTRE_TITLE = "Остаются отменёнными по вине центра";
/** DAYOFF-1 FIX1 СФ5 / ЭФ1: the one-off lessons whose cancellation already waits for the owner: the day off does not change them (a calm block, the number = the rows). */
export const KEPT_WAITING_TITLE = "Ждут решения — выходной их не меняет";
/** The lessons that come back to «Ждут решения» after «Отменить выходной» are a list of their own: they do not stay «отменёнными». */
export const WAITING_AGAIN_TITLE = "Снова будут ждать решения";

/** The lessons of «Отменить выходной» that stay as they are: the ones that wait for a decision again (`waiting_again`) and the ones that stay cancelled. */
export function keptSplit(kept: readonly DayOffLesson[]): { waiting: DayOffLesson[]; cancelled: DayOffLesson[] } {
  return { waiting: kept.filter((lesson) => lesson.code === "waiting_again"), cancelled: kept.filter((lesson) => lesson.code !== "waiting_again") };
}

/**
 * The block «Останутся отменёнными» (without the lessons that wait for a decision again): when EVERY lesson has the same short reason it moves into the title
 * («Останутся отменёнными — отменены вручную») and the lines have no suffix; different reasons stay on their lines.
 */
export function keptBlock(kept: readonly DayOffLesson[]): { title: string; lessons: DayOffLesson[]; note: string | null } {
  const cancelled = keptSplit(kept).cancelled;
  const lessons = keptLessonsForList(cancelled);
  const codes = new Set(cancelled.map((lesson) => lesson.code ?? null));
  const first = cancelled[0];
  const common = cancelled.length > 0 && codes.size === 1 && first.code && KEPT_SHORT[first.code] ? keptReasonShort(first, true) : null;
  if (common) return { title: `${KEPT_TITLE} — ${common}`, lessons: lessons.map((lesson) => ({ ...lesson, reason: null })), note: null };
  // DAYOFF-1 `period_closed` (the closed month of the teacher): one sentence of the server for the whole block (a day off over a week gives many such lines) - ONCE under the title, not on every line
  const reasons = new Set(lessons.map((lesson) => lesson.reason));
  const same = lessons.length > 1 && codes.size === 1 && first.code === "period_closed" && reasons.size === 1 ? lessons[0].reason : null;
  if (same) return { title: KEPT_TITLE, lessons: lessons.map((lesson) => ({ ...lesson, reason: null })), note: same };
  return { title: KEPT_TITLE, lessons, note: null };
}

/** The lessons of «Останутся отменёнными» with the reason put shortly. */
export function keptLessonsForList(kept: readonly DayOffLesson[]): DayOffLesson[] {
  return kept.map((lesson) => ({ ...lesson, reason: keptReasonShort(lesson) }));
}

/**
 * «28.10 · 10:00–10:45 · Группа — была замена: Имя Ф.»: the line of the lesson is the SAME function as in the lists (rule 48), then «— была замена».  The group and the times come from the
 * warning; the lesson that came back (`restored`) fills what the warning does not have.
 */
export function dayOffNotRestoredLine(warning: DayOffWarning, lessons: readonly DayOffLesson[] = []): string {
  const found = lessons.find((item) => item.lessonId === warning.lessonId && item.date === warning.date && (!warning.groupId || item.groupId === warning.groupId));
  const line = dayOffLessonLine({
    groupId: warning.groupId ?? found?.groupId ?? "",
    groupName: warning.groupName ?? found?.groupName ?? "",
    lessonId: warning.lessonId ?? found?.lessonId ?? "",
    date: warning.date ?? found?.date ?? "",
    startTime: warning.startTime ?? found?.startTime ?? null,
    endTime: warning.endTime ?? found?.endTime ?? null,
    reason: null,
  });
  const who = (warning.substituteName ?? "").trim();
  return `${line ? `${line} — ` : ""}${who ? `была замена: ${who}` : "была замена"}`;
}

/** R3 #1 (I-6): a day off cancels the lessons of every group at once - deductions of the students and the pay of the teachers move with it: the owner and an administrator with the money right give and cancel it. */
/** UX pack №7: short - who may, and what the person sees. */
export const DAY_OFF_NO_RIGHT_TEXT = "Назначает и отменяет владелец или администратор с доступом к деньгам. Список выходных виден вам, менять его нельзя.";
