/**
 * #154 «Разовые уроки: отработка / дополнительный» - the pure part of the front: the shapes of the server (artifacts/analysis/P154_API.md v2),
 * the words of every refusal, the rights of each role, the lines of a lesson and of a row «Ждут решения».
 *
 * The rule (SPEC §0): a one-off lesson has a PURPOSE.  «Отработка» (`makeup`) is a lesson made up for one cancelled lesson of the group; its
 * money is that of an ordinary lesson.  «Дополнительный» (`extra`) is free for the students whatever the way of payment; the teacher gets
 * nothing (`none`), asks to be paid (`wait`: the owner / administrator decides after the lesson) or is paid (`paid`).  A copy made by a move
 * is `moved`: nothing is said about it.
 *
 * LESSONS 16 / 17 (no role by default), 45 (a teacher sees neither amounts nor decisions), 46 (every code of the server has words here, a test
 * for each), 48 (one line of a lesson for every list).
 */
import { formatBusinessDate, formatIsoDateLabel, formatLessonWhen, formatWeekdayDate, monthYearLabelRu } from "./business-time";
import { genitiveShortName } from "./name-case";
import { monthLabel } from "./ru-calendar";
import { pluralRu } from "./plural";
import { formatMoney, formatSignedMoney } from "./money-format";
import { dayAndDateLabel, errorMessageOf, opsErrorCode, opsErrorDetail, teacherConflictLine } from "./ops-errors";
import type { TeacherConflict } from "./ops-b-types";

// ── shapes of the server ────────────────────────────────────────────────────────────────────────────────

export type OneOffPurpose = "makeup" | "extra" | "moved";
export type OneOffMoney = "none" | "wait" | "paid";

/** The lesson a make-up is for (`madeUpFor`), or the make-up of a cancelled lesson (`madeUpBy`, with its `label`). */
export interface MadeUpRef {
  lessonId: string;
  date: string;
  startTime: string;
  endTime: string;
  label?: string | null;
}

/** The fields of a lesson that say what it is for: in the schedule, the journal of a group and the card of a student. */
export interface LessonPurposeFields {
  purpose?: OneOffPurpose | null;
  purposeLabel?: string | null;
  madeUpFor?: MadeUpRef | null;
  madeUpBy?: MadeUpRef | null;
  /** Owner / administrator, and a teacher for the lesson of his group or one he created; never a student or a parent. */
  money?: OneOffMoney | null;
  moneyLabel?: string | null;
}

/** `GET /org/groups/{id}/makeup-candidates`: `reason` only for an owner / administrator (and, from the round of fixes, a teacher of his group), `null` otherwise. */
export interface MakeupCandidate {
  lessonId: string;
  lessonDate: string;
  startTime: string;
  endTime: string;
  label: string;
  reason: string | null;
}
export interface MakeupCandidates {
  items: MakeupCandidate[];
  emptyReason: string | null;
}

/** The sheet of a teacher for the month of a lesson; `status` is the owner's only (an administrator gets `null`: the amounts are the owner's). */
export interface DecisionPayrollSheet {
  month: string;
  status: "unpaid" | "due" | "settled" | "overpaid" | null;
}

export interface OneOffDecisionItem {
  lessonId: string;
  groupId: string;
  groupName: string;
  lessonDate: string;
  startTime: string;
  endTime: string;
  /** #159: only an additional lesson waits for a decision (a make-up is an ordinary lesson and never does); LEDGER-FREEZE В: `series` - a NEW weekly lesson added in the middle of a running month. */
  purpose: "extra" | "series";
  /** LEDGER-FREEZE В: `series` is the card of a new weekly lesson (decided per group and slot: `groupId` + `lessonId`); absent / `one_off` - an additional lesson. */
  kind?: "one_off" | "series";
  /** Series: the dates inside the running months of the students and the server's words for them («ср 18.11, ср 25.11»). */
  dates?: string[];
  datesText?: string;
  /** Series: when the record of the slot was made (naive UTC, ISO). */
  addedAt?: string | null;
  /** Series: what is decided already - `wait` | `free` | `paid` / `wait` | `include` | `none`. */
  studentsDecision?: "wait" | "free" | "paid";
  payrollDecision?: "wait" | "include" | "none";
  /** Part Д п.4 (contract, the server does not send it yet): the server's line of the calculation «если решить сейчас» (past lessons are free - said in it), null for a role without the money; false: «Платно» is not possible any more (the first lesson began). */
  calcText?: string | null;
  /** Part Д п.16: the label of the tile «Платно» (the price of a lesson); absent - «Платно». */
  paidLabel?: string | null;
  /** Pack 6 (T2): the ready line under the title of the card of a series - «Автор: Рахимова Д., 14.11 · 6 ученикам месяц уже начислен»; absent (an older server) - no line. */
  cardLine?: string | null;
  canMakePaid?: boolean;
  /** The question of the server («Дополнительный урок — оплатить преподавателю?») - the screen words its own question (`decisionQuestion`, §1: «Включить урок в зарплату …?»). */
  title: string;
  teacher: { id: string; name: string } | null;
  createdBy: { id: string; name: string; role: string } | null;
  studentsPresent: number;
  studentsTotal: number;
  /** Money-1 A3 (ЗП-07): for how many students «Включить в зарплату» counts - every student whose mark counts (rule 4.3: «Не был» counts), not only the ones who came. */
  studentsPaid?: number;
  /** Money-1 A3: the OWNER only (LESSONS 45) - what «Включить в зарплату» adds to the pay of the teacher, `amount` a sum or null with `reason` (`RATE_MISSING` | `NO_STUDENTS`) why it cannot be counted. */
  moneyEstimate?: { amount: number | null; reason: string | null } | null;
  payrollSheet: DecisionPayrollSheet | null;
  /** Walk of 05.11, D-4: the month of the teacher is closed - «Включить в зарплату» / «Не включать» are blocked until it is reopened (an older server does not say: not closed). */
  periodClosed?: boolean;
}
export interface OneOffDecisionsOut {
  total: number;
  items: OneOffDecisionItem[];
}
/**
 * R3 #28: a DECIDED additional lesson (`GET /auth/org/one-off-decisions/decided?month=`): the fields of a waiting one plus what was decided, by whom and when.
 * `canUndo: false` - the month of the teacher is closed: «Переоткрыть месяц» first, then «Отменить решение» (the undo itself is `money-decision {"decision":"undo"}`).
 */
export interface DecidedOneOffItem extends OneOffDecisionItem {
  money: "paid" | "none";
  decidedAt: string | null;
  decidedBy: { id: string; name: string; role: string } | null;
  canUndo: boolean;
  periodClosed: boolean;
}
export interface DecidedOneOffsOut {
  total: number;
  items: DecidedOneOffItem[];
}

export const DECIDED_TITLE = "Решения по дополнительным урокам";
export const DECIDED_HINT = "Что решили по дополнительным урокам за месяц. Решение можно отменить, пока месяц не закрыт.";
export const DECIDED_EMPTY_TEXT = "В этом месяце по дополнительным урокам решений нет.";
export const DECIDED_LOAD_ERROR_TEXT = "Не удалось загрузить решённые дополнительные уроки. Повторите попытку.";
export const DECIDED_MONTH_CLOSED_TEXT = "Месяц закрыт — сначала переоткройте его, потом отмените решение";

/** What was decided, in words (§1: «Включить в зарплату» / «Не включать»): the lesson went into the pay of the teacher or not. */
export function decidedMoneyText(money: "paid" | "none"): string {
  return money === "paid" ? "Включён в зарплату" : "Не включён в зарплату";
}

/** «Рахимов Т. · 05.11.2026 14:20» - who decided and when (a piece that is not known is left out). */
export function decidedByLine(item: Pick<DecidedOneOffItem, "decidedBy" | "decidedAt">, formatWhen: (value: string | null | undefined) => string): string {
  return [item.decidedBy?.name ? `решил ${item.decidedBy.name}` : "", formatWhen(item.decidedAt)].filter(Boolean).join(" · ");
}

/** The answer of the list of decided lessons, read without surprises: a row with no lesson is dropped, `canUndo` is false unless the server said true. */
export function normalizeDecided(raw: unknown): DecidedOneOffsOut {
  const source = (raw ?? {}) as { total?: unknown; items?: unknown };
  const items: DecidedOneOffItem[] = [];
  for (const entry of Array.isArray(source.items) ? source.items : []) {
    const row = entry as Partial<DecidedOneOffItem> | null;
    if (!row || typeof row.lessonId !== "string" || typeof row.lessonDate !== "string") continue;
    items.push({
      ...(row as DecidedOneOffItem),
      money: row.money === "paid" ? "paid" : "none",
      decidedAt: row.decidedAt ?? null,
      decidedBy: row.decidedBy ?? null,
      canUndo: row.canUndo === true,
      periodClosed: row.periodClosed === true,
    });
  }
  return { total: typeof source.total === "number" ? source.total : items.length, items };
}

export type OneOffDecision = "pay" | "skip";
/** Money-1 A3: `undo` takes the decision back (the lesson waits again) while the month of the teacher is open. */
export type OneOffDecisionAction = OneOffDecision | "undo";
export interface MoneyDecisionOut {
  lessonId: string;
  money: "paid" | "none" | "wait";
  payrollSheet: DecisionPayrollSheet | null;
  /** Walk of 05.11, D-4/D-5: what the decision does to the saved sheet of the month (a preview before, the past tense after); read by `moneyEffectsOf`. */
  moneyEffects?: unknown;
  dryRun?: boolean;
}

// ── roles ───────────────────────────────────────────────────────────────────────────────────────────────

/**
 * How the form «Добавить занятие» offers the pay of the teacher (#159): `manager` decides it (the owner, an administrator WITH the money access) and chooses
 * «Не включать в зарплату / Включить в зарплату»; `teacher` asks («Прошу включить в зарплату») or says nothing is due; `admin_ask` (#159 M1) is an administrator WITHOUT the access: the same two
 * choices, worded for HIM («Попросить включить в зарплату» - the owner or an administrator with the access decides after the lesson; «Не включать в зарплату» - the teacher gets nothing), not in the voice of
 * a teacher.  Anyone else (or nobody) gets `null`: the form is not offered.
 */
export type OneOffRole = "manager" | "teacher" | "admin_ask";

/** May this user decide the money of a teacher: the owner, an administrator whose profile says `payments_access: true`.  An absent field is NO right (LESSONS 17: nothing is guessed). */
export function canDecideMoney(user: { org_role?: string | null; payments_access?: boolean | null } | null | undefined): boolean {
  const role = user?.org_role ?? null;       // only the role in THIS centre; the global `role` is never a guess (LESSONS 17)
  return role === "owner" || (role === "admin" && user?.payments_access === true);
}

export function oneOffRoleOf(user: { org_role?: string | null; payments_access?: boolean | null } | null | undefined): OneOffRole | null {
  const role = user?.org_role ?? null;
  if (role === "owner" || role === "admin") return canDecideMoney(user) ? "manager" : "admin_ask";
  if (role === "teacher") return "teacher";
  return null;
}

// ── the choice in the form «Добавить занятие» ────────────────────────────────────────────────────────────

export interface OneOffChoice {
  purpose: "makeup" | "extra" | null;
  money: "none" | "wait" | "paid" | null;
  /** The cancelled lesson of a make-up: `<lessonId>|<date>` (see {@link candidateKey}); "" = not chosen. */
  target: string;
}

export function emptyChoice(role: OneOffRole | null): OneOffChoice {
  // who asks (a teacher, an administrator without the access) has «Прошу включить в зарплату» until he says otherwise; who decides chooses, nothing is chosen for him (his choice is money)
  return { purpose: null, money: role === "teacher" || role === "admin_ask" ? "wait" : null, target: "" };
}

export interface MoneyChoice {
  value: "none" | "wait" | "paid";
  label: string;
  hint: string;
}

/** The money of an additional lesson by the role (SPEC §2): who asks (`teacher`) says `wait` or `none`; who decides (`manager`) sets `none` or `paid`. */
export function moneyChoicesFor(role: OneOffRole | null): MoneyChoice[] {
  if (role === "teacher") {
    return [
      { value: "wait", label: "Прошу включить в зарплату", hint: "После урока решит владелец или администратор с доступом к деньгам" },
      { value: "none", label: "Не включать в зарплату", hint: "За этот урок вы ничего не получите" },
    ];
  }
  if (role === "admin_ask") {
    return [
      { value: "wait", label: "Попросить включить в зарплату", hint: "Решит владелец или администратор с доступом к деньгам после урока" },
      { value: "none", label: "Не включать в зарплату", hint: "Преподаватель ничего не получит за этот урок" },
    ];
  }
  if (role === "manager") {
    return [
      { value: "none", label: "Не включать в зарплату", hint: "В зарплату преподавателя урок не войдёт" },
      { value: "paid", label: "Включить в зарплату", hint: "Урок войдёт в зарплату, как обычный" },
    ];
  }
  return [];
}

export const PURPOSE_QUESTION = "Что это за урок?";
export const PURPOSE_CHOICES: ReadonlyArray<{ value: "makeup" | "extra"; title: string; hint: string }> = [
  { value: "makeup", title: "Отработка отменённого урока", hint: "Взамен урока, который отменил центр" },
  { value: "extra", title: "Дополнительный урок", hint: "Сверх расписания" },
];
export const EXTRA_FREE_FOR_STUDENTS = "Ученикам дополнительный урок бесплатен: с них за него ничего не списывается.";
export const MONEY_QUESTION = "Зарплата за урок";
export const MAKEUP_TARGET_LABEL = "Какой урок отрабатываем";
export const MAKEUP_TARGET_PLACEHOLDER = "Выберите отменённый урок";
export const MAKEUP_MONEY_NOTE = "Отработка — обычный урок. Перерасчёт за отменённый урок снимается; кто не пришёл — урок засчитан, как пропуск обычного урока. С подтверждённой уважительной причиной перерасчёт остаётся.";
export const MAKEUP_LOADING_TEXT = "Ищем отменённые уроки…";
export const MAKEUP_LOAD_ERROR_TEXT = "Не удалось загрузить отменённые уроки. Повторите попытку.";
export const MAKEUP_EMPTY_FALLBACK = "Нет отменённых уроков, которые можно отработать";
export const PURPOSE_REQUIRED_TEXT = "Выберите, что это за урок: отработка или дополнительный";
export const MONEY_REQUIRED_TEXT = "Выберите, как оплатить урок преподавателю";
export const MAKEUP_TARGET_REQUIRED_TEXT = "Выберите отменённый урок, который отрабатывается";
export const NO_ONE_OFF_RIGHT_TEXT = "Добавить разовое занятие может преподаватель группы, администратор или владелец";

export const candidateKey = (candidate: Pick<MakeupCandidate, "lessonId" | "lessonDate">): string => `${candidate.lessonId}|${candidate.lessonDate}`;

/** «пн 02.11, 10:00–11:30 · Преподаватель заболел» - the cancelled lesson as the list of the form shows it (the reason only when the server sent one). */
export function candidateOptionLabel(candidate: MakeupCandidate): string {
  const reason = (candidate.reason ?? "").trim();
  return reason ? `${candidate.label} · ${reason}` : candidate.label;
}

/** Why the make-up cannot be chosen: the server's own sentence, else the short one. */
export function makeupUnavailableText(candidates: Pick<MakeupCandidates, "emptyReason"> | null | undefined): string {
  return (candidates?.emptyReason ?? "").trim() || MAKEUP_EMPTY_FALLBACK;
}

/** What is wrong with the choice (the text under the form), or null.  The server checks all of it again. */
export function choiceProblem(choice: OneOffChoice, role: OneOffRole | null, candidates: MakeupCandidates | null): string | null {
  if (role === null) return NO_ONE_OFF_RIGHT_TEXT;
  if (choice.purpose === null) return PURPOSE_REQUIRED_TEXT;
  if (choice.purpose === "makeup") {
    if (!choice.target) return MAKEUP_TARGET_REQUIRED_TEXT;
    if (candidates && !candidates.items.some((item) => candidateKey(item) === choice.target)) return MAKEUP_TARGET_REQUIRED_TEXT;
    return null;
  }
  if (!choice.money || !moneyChoicesFor(role).some((item) => item.value === choice.money)) return MONEY_REQUIRED_TEXT;
  return null;
}

/** The fields of `POST /org/schedule/occurrences` that the choice adds; the front always sends the purpose (SPEC §2). */
export function choicePayload(choice: OneOffChoice): { purpose: "makeup" | "extra"; money?: OneOffMoney; madeUpLessonId?: string; madeUpDate?: string } {
  if (choice.purpose === "makeup") {
    const [madeUpLessonId, madeUpDate] = choice.target.split("|");
    return { purpose: "makeup", madeUpLessonId, madeUpDate };
  }
  if (choice.purpose === "extra" && choice.money) return { purpose: "extra", money: choice.money };
  throw new Error(PURPOSE_REQUIRED_TEXT);
}

/** The text after a save: what was added. */
export function oneOffAddedText(choice: Pick<OneOffChoice, "purpose">): string {
  return choice.purpose === "makeup" ? "Отработка добавлена в расписание группы" : "Дополнительный урок добавлен в расписание группы";
}

// ── the words of every refusal ──────────────────────────────────────────────────────────────────────────

export const MAKEUP_DAYS = 60;

const MAKEUP_NOT_ALLOWED_TEXT: Readonly<Record<string, string>> = {
  NOT_FOUND: "Этого урока уже нет в расписании группы: отработать его нельзя",
  NOT_CANCELLED: "Урок не отменён — отрабатывать нечего",
  ONE_OFF: "Разовый урок отработать нельзя. Добавьте новый урок",
  HOLIDAY: "Урок отменён как праздник или выходной: перерасчёта нет, отрабатывать нечего. Добавьте дополнительный урок",
  NO_KIND: "Это отмена до обновления: отработать её нельзя. Добавьте дополнительный урок",
  MOVED: "Урок перенесён — отрабатывать нечего",
  TOO_OLD: `Отработать можно урок, отменённый не позже ${MAKEUP_DAYS} дней назад`,
};
const MAKEUP_NOT_ALLOWED_FALLBACK = "Этот урок отработать нельзя";

export const MAKEUP_EXISTS_TEXT = "По уроку уже назначена отработка: сначала отмените её";
export const RESTORE_MAKEUP_TARGET_TEXT = "Отменённый урок, который отрабатывался, уже изменён или у него другая отработка: вернуть отработку нельзя";

/** «У группы уже есть урок в это время: пн, 05.11 16:00–17:00» - the first clash named; the server lists up to 20 and a `total`. */
function groupBusyText(error: unknown): string {
  const detail = opsErrorDetail<{ code: string; message: string; conflicts?: Array<{ date?: string; startTime?: string; endTime?: string }>; total?: number }>(error);
  const first = detail?.conflicts?.[0];
  const head = "У группы уже есть урок в это время";
  if (!first?.date || !first.startTime || !first.endTime) return head;
  const more = Math.max(detail?.total ?? 0, detail?.conflicts?.length ?? 0) - 1;
  return `${head}: ${dayAndDateLabel(first.date)} ${first.startTime}–${first.endTime}${more > 0 ? ` и ещё ${more}` : ""}`;
}

function teacherBusyText(error: unknown): string {
  const detail = opsErrorDetail<{ code: string; message: string; conflicts?: TeacherConflict[]; total?: number }>(error);
  const first = detail?.conflicts?.[0];
  const head = "У преподавателя в это время уже есть урок";
  if (!first) return head;
  const more = Math.max(detail?.total ?? 0, detail?.conflicts?.length ?? 0) - 1;
  return `${head}. ${teacherConflictLine(first)}${more > 0 ? ` и ещё ${more}` : ""}`;
}

/** Codes whose words are written here; every other code is left to the caller. */
export const ONE_OFF_CODES: readonly string[] = [
  "MAKEUP_NOT_ALLOWED", "MAKEUP_EXISTS", "MOVE_IN_PAST", "MOVE_TOO_FAR", "MOVE_SAME_SLOT", "SERIES_ENDED", "GROUP_BUSY", "TEACHER_BUSY", "STUDENT_BUSY",
  "TEACHER_REQUIRED", "LESSON_ALREADY_STARTED", "PURPOSE_REQUIRED", "PURPOSE_INVALID", "MONEY_REQUIRED", "MONEY_INVALID", "MAKEUP_TARGET_REQUIRED",
  "MAKEUP_TARGET_NOT_ALLOWED", "RESTORE_MAKEUP_TARGET", "ONE_OFF_NOT_FOUND", "DECISION_NOT_ALLOWED", "LESSON_NOT_COMPLETED", "ALREADY_DECIDED",
  "NOT_A_MEMBER", "DECISION_FORBIDDEN", "MONEY_RIGHT_REQUIRED",
];

/**
 * The refusals of the new lesson and of the decision in plain words (never the code).  Null when the code is not one of #154: the caller
 * words it as it did before.  A make-up and a move share the codes of the slot, so those sentences speak of «урок», not of «перенос».
 */
export function oneOffErrorText(error: unknown): string | null {
  const code = opsErrorCode(error);
  if (!code) return null;
  switch (code) {
    case "MAKEUP_NOT_ALLOWED": {
      const reason = (opsErrorDetail<{ code: string; message: string; reasonCode?: string }>(error)?.reasonCode ?? "").trim();
      return MAKEUP_NOT_ALLOWED_TEXT[reason] ?? MAKEUP_NOT_ALLOWED_FALLBACK;
    }
    case "MAKEUP_EXISTS": return MAKEUP_EXISTS_TEXT;
    case "MOVE_IN_PAST": return "Это время уже прошло. Выберите дату и время впереди";
    case "MOVE_TOO_FAR": return `Назначить можно не дальше чем на ${MAKEUP_DAYS} дней вперёд`;
    case "MOVE_SAME_SLOT": return "Это дата и время отменённого урока. Выберите другую дату или время";
    case "SERIES_ENDED": return "Постоянный урок прекращается раньше этой даты. Выберите более раннюю дату";
    case "GROUP_BUSY": return groupBusyText(error);
    case "TEACHER_BUSY": return teacherBusyText(error);
    case "STUDENT_BUSY": return "В это время у учеников группы есть другой урок";
    case "TEACHER_REQUIRED": return "У группы нет преподавателя. Выберите преподавателя в карточке группы";
    case "LESSON_ALREADY_STARTED": return "Урок уже начался: удалить его нельзя";
    case "PURPOSE_REQUIRED": return PURPOSE_REQUIRED_TEXT;
    case "PURPOSE_INVALID": return PURPOSE_REQUIRED_TEXT;
    case "MONEY_REQUIRED": return MONEY_REQUIRED_TEXT;
    case "MONEY_INVALID": return "Такой вариант вам недоступен. Выберите другой";
    case "MAKEUP_TARGET_REQUIRED": return MAKEUP_TARGET_REQUIRED_TEXT;
    case "MAKEUP_TARGET_NOT_ALLOWED": return "Отменённый урок указывается только у отработки";
    case "RESTORE_MAKEUP_TARGET": return RESTORE_MAKEUP_TARGET_TEXT;
    case "ONE_OFF_NOT_FOUND": return "Урок не найден: возможно, его уже удалили. Обновите страницу";
    case "DECISION_NOT_ALLOWED": return "По этому уроку решение не нужно";
    case "LESSON_NOT_COMPLETED": return "Урок ещё не проведён: решить можно после урока";
    case "ALREADY_DECIDED": return "Решение по этому уроку уже принято. Обновите страницу";
    case "NOT_A_MEMBER": return "Вы не состоите в этом центре. Войдите заново или обратитесь к владельцу";
    case "DECISION_FORBIDDEN": return "Решение по зарплате принимают только владелец и администратор с доступом к деньгам";
    case "MONEY_RIGHT_REQUIRED": return MONEY_RIGHT_TEXT;
    default: return null;
  }
}

/** The words of any refusal on these screens: one of ours, else the server's own text, else `fallback`. */
export function oneOffRefusalText(error: unknown, fallback: string): string {
  return oneOffErrorText(error) ?? errorMessageOf(error, fallback);
}

/** The server refused the decision for want of the right of money (#159): the owner took it back, or the profile was old. */
export function isMoneyRightRefusal(error: unknown): boolean {
  return opsErrorCode(error) === "MONEY_RIGHT_REQUIRED";
}

/** The decision was already taken (by the other administrator, or twice): the row is gone, the list is read again. */
export function isAlreadyDecided(error: unknown): boolean {
  const code = opsErrorCode(error);
  return code === "ALREADY_DECIDED" || code === "DECISION_NOT_ALLOWED" || code === "ONE_OFF_NOT_FOUND";
}

// ── the lines of a lesson (one function for every list: LESSONS 48) ───────────────────────────────────────

/** «пн 05.11» - the weekday and the date. */
export function shortDay(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate ?? "")) return isoDate ?? "";
  return formatIsoDateLabel(isoDate, { weekday: "short", day: "2-digit", month: "2-digit" }).replace(",", "");
}

/** «Геометрия 8 · ср, 4 ноября · 10:00–11:00» - the lesson of a row and of the title line of a window (§1: dates of headings and rows are «ср, 4 ноября»). */
export function decisionLessonLine(item: Pick<OneOffDecisionItem, "groupName" | "lessonDate" | "startTime" | "endTime">): string {
  return formatLessonWhen({ date: item.lessonDate, startTime: item.startTime, endTime: item.endTime, groupName: item.groupName });
}

/** «пришёл 1 из 10» / «пришли 2 из 3»: the verb agrees with the number that follows it (21 - «пришёл», 12 - «пришли»). */
export function presentLine(present: number, total: number): string {
  const n = Math.max(0, Math.trunc(Number(present) || 0));
  const of = Math.max(0, Math.trunc(Number(total) || 0));
  return n % 10 === 1 && n % 100 !== 11 ? `пришёл ${n} из ${of}` : `пришли ${n} из ${of}`;
}

/** «провёл Рахимов Т. · пришли 2 из 3» - who held the lesson and how many students came (a sentence of its own starts with a capital: the window does it). */
export function decisionWhoLine(item: Pick<OneOffDecisionItem, "teacher" | "studentsPresent" | "studentsTotal">): string {
  const who = item.teacher?.name ? `преподаватель: ${item.teacher.name}` : "преподаватель не указан";
  return `${who} · ${presentLine(item.studentsPresent, item.studentsTotal)}`;
}


/** «в зарплату Эргашева К.» when the surname declines reliably, else «в зарплату преподавателя» (UX pack: no guessing of a case). */
export function teacherPayPhrase(teacherName: string | null | undefined): string {
  const genitive = genitiveShortName(teacherName);
  return genitive ? `в зарплату ${genitive}` : "в зарплату преподавателя";
}

/** The same, for «Исключить урок из …»: «зарплаты Эргашева К.» / «зарплаты преподавателя». */
export function teacherPayPhraseFrom(teacherName: string | null | undefined): string {
  const genitive = genitiveShortName(teacherName);
  return genitive ? `зарплаты ${genitive}` : "зарплаты преподавателя";
}

/** The filter of the page «Замены» (a group, a teacher) and its search (a group or a teacher) applied to a row of money. */
export function decisionMatches(item: Pick<OneOffDecisionItem, "groupId" | "groupName" | "teacher">, query: { groupId?: string; teacherId?: string; search?: string }): boolean {
  if (query.groupId && item.groupId !== query.groupId) return false;
  if (!query.groupId && query.teacherId && item.teacher?.id !== query.teacherId) return false;
  const text = (query.search ?? "").trim().toLowerCase();
  return !text || item.groupName.toLowerCase().includes(text) || (item.teacher?.name ?? "").toLowerCase().includes(text);
}

/**
 * «Просит включить в зарплату: Рахимов Т.» - only when the one who asked is NOT the one who held the lesson (a teacher asks for his own lesson: it says nothing new), and only a teacher - or an
 * administrator without the right of money (#159: he asks as a teacher) - asks; null for the owner's own lesson.  Who is who: by id; with no id on a side, by the name (nothing is guessed from a missing id: LESSONS 17).
 */
export function decisionAskedLine(item: Pick<OneOffDecisionItem, "purpose" | "createdBy"> & { teacher?: OneOffDecisionItem["teacher"] }): string | null {
  const asker = item.createdBy;
  if (item.purpose !== "extra" || (asker?.role !== "teacher" && asker?.role !== "admin") || !asker?.name) return null;
  const holder = item.teacher ?? null;
  if (holder) {
    const same = asker.id && holder.id ? asker.id === holder.id : Boolean(holder.name) && holder.name === asker.name;
    if (same) return null;
  }
  return `Просит включить в зарплату: ${asker.name}`;
}

// ── the pay of the month that is already saved / paid ────────────────────────────────────────────────────

const SUM_CHANGES = "изменится сумма: доплатить или переплата";

/**
 * SPEC §4.5: a decision after the payout of a CLOSED month is not blocked, but it is said.  The owner's `status` tells: anything but `unpaid` means the sheet is (partly) paid.  An administrator gets
 * `status: null` with the sheet's month (the amounts are the owner's): there is a saved sheet, so the pay of the teacher will change, and the sentence does not claim «выплачена».  No saved sheet - nothing to say.
 * (UX pack №1: the WINDOW of a decision does not use it - an open month is not «выплачен»; it says «Уже выплачено … — до новой суммы останется …» in the block `Что изменится`.)
 */
export function payrollWarning(sheet: DecisionPayrollSheet | null | undefined): string | null {
  if (!sheet || !/^\d{4}-\d{2}$/.test(sheet.month ?? "")) return null;
  const month = monthYearLabelRu(sheet.month);
  if (sheet.status === "unpaid") return null;
  if (sheet.status === null) return `Зарплата за ${month} уже сохранена — ${SUM_CHANGES}`;
  return `Зарплата за ${month} выплачена — ${SUM_CHANGES}`;
}

export const MONEY_RIGHT_TEXT = "Решение по зарплате принимает владелец или администратор с доступом к деньгам";
export const DECISION_PAY_LABEL = "Включить в зарплату";
export const DECISION_SKIP_LABEL = "Не включать";
export const DECISIONS_GROUP_TITLE = "Дополнительные уроки ждут решения";
export const DECISIONS_GROUP_HINT = "Решение принимает владелец или администратор с доступом к деньгам: включить урок в зарплату преподавателя или нет. Решение можно отменить, пока месяц не закрыт.";
/** An administrator without the money access sees the queue and the status, not the buttons (#159). */
export const DECISIONS_GROUP_HINT_VIEW = MONEY_RIGHT_TEXT;
/** «Решает владелец: 2 дополнительных урока» - the one card of an administrator without the money access (UX pack №7; it is information, not his task: #159 M2, U4). */
export function decisionsViewLine(count: number): string {
  const n = Math.max(0, Math.trunc(Number(count) || 0));
  return `Решает владелец: ${n} ${pluralRu(n, "дополнительный урок", "дополнительных урока", "дополнительных уроков")}`;
}

export interface DecisionFact { key: "present" | "students" | "pay" | "undo"; label: string; value: string }

/**
 * The explanation of the window of a decision as FOUR rows «label - value» (owner 06.11, UX pack §5.3): who came, what it is for the students, what goes into the salary, until when it can be undone.
 * (Not a paragraph: the eye finds the row it needs.)  `month` of the lesson names the month in «пока ноябрь не закрыт».
 */
export function decisionFacts(
  item: Pick<OneOffDecisionItem, "studentsPresent" | "studentsTotal" | "studentsPaid" | "lessonDate">,
  decision: OneOffDecision,
): DecisionFact[] {
  const n = typeof item.studentsPaid === "number" && item.studentsPaid >= 0 ? Math.trunc(item.studentsPaid) : null;
  const who = n === null ? "за всех учеников" : n === 1 ? "за 1 ученика" : `за всех ${n} учеников`;
  const month = monthLabel(item.lessonDate.slice(0, 7), item.lessonDate);
  return [
    { key: "present", label: "Пришли", value: `${Math.max(0, Math.trunc(Number(item.studentsPresent) || 0))} из ${Math.max(0, Math.trunc(Number(item.studentsTotal) || 0))}` },
    { key: "students", label: "Для учеников", value: "бесплатно — урок не списывается и не оплачивается" },
    { key: "pay", label: "В зарплату", value: decision === "pay" ? `${who}, включая отметку «Не был»` : "не войдёт" },
    { key: "undo", label: "Отменить", value: `можно, пока ${month} не закрыт` },
  ];
}

/** The reasons the server cannot count the pay of the lesson (`moneyEstimate.reason`), in words. */
const ESTIMATE_REASON_TEXT: Record<string, string> = {
  RATE_MISSING: "Ставка преподавателя не задана — сумму посчитать нельзя",
  NO_STUDENTS: "У урока нет учеников — суммы нет",
};

/**
 * What «Включить в зарплату» adds, for the OWNER, when the month has NO saved sheet (the preview of the decision names no sum): «Преподавателю ≈ 125 000 сум» or why it cannot be counted.  Nothing for
 * «Не включать»; nothing when the preview names the sum of the sheet itself (rule 87: the same number is not said twice).  The server decides who sees the sum (`moneyEstimate` is absent for everybody but the owner).
 */
export function decisionPayLines(item: Pick<OneOffDecisionItem, "moneyEstimate">, decision: OneOffDecision, withEstimate = true): string[] {
  if (decision !== "pay" || !withEstimate) return [];
  const estimate = item.moneyEstimate;
  if (!estimate) return [];
  if (typeof estimate.amount === "number") return [`Преподавателю ≈ ${formatMoney(estimate.amount)}`];
  return estimate.reason && ESTIMATE_REASON_TEXT[estimate.reason] ? [ESTIMATE_REASON_TEXT[estimate.reason]] : [];
}

/** D-4 (walk of 05.11): the month of the teacher is closed - the row says so and offers «Переоткрыть месяц» to who may; «Включить в зарплату» / «Не включать» wait. */
export const DECISION_MONTH_CLOSED_TEXT = "Месяц закрыт — сначала переоткройте его, потом решите";
/** «Включить в зарплату» in a month that has no saved sheet yet: the block of the preview is empty, and says what happens instead of «деньги не изменятся». */
export function decisionNoSheetText(month: string | null | undefined, decision: OneOffDecision, today?: string): string {
  const name = month && /^\d{4}-\d{2}$/.test(month) ? `за ${monthLabel(month, today ?? formatBusinessDate())} ` : "";
  return decision === "pay"
    ? `Зарплата ${name}ещё не сохранена: урок войдёт в неё при сохранении.`
    : `Зарплата ${name}ещё не сохранена: урок в неё не войдёт.`;
}

/**
 * The whole text of the window of a decision in a month with no saved sheet: the sentence, and - for the OWNER, when the estimate names a sum - the sum inside it («… при сохранении (≈ 38 000 сум).»); the other
 * estimate lines («Ставка преподавателя не задана …») follow the sentence.  One whole phrase per case: the sentence is not cut and glued again by its words.
 */
export function decisionNoSheetLine(month: string | null | undefined, item: Pick<OneOffDecisionItem, "moneyEstimate">, decision: OneOffDecision, payLines: ReadonlyArray<string>, today?: string): string {
  // `payLines` are the lines of `decisionPayLines` (empty when the sheet names its own sum): the estimate goes inside the sentence only when it IS the one line there is
  const amount = decision === "pay" && payLines.length === 1 ? item.moneyEstimate?.amount : null;
  if (typeof amount === "number") {
    const name = month && /^\d{4}-\d{2}$/.test(month) ? `за ${monthLabel(month, today ?? formatBusinessDate())} ` : "";
    return `Зарплата ${name}ещё не сохранена: урок войдёт в неё при сохранении (≈ ${formatMoney(amount)}).`;
  }
  return [decisionNoSheetText(month, decision, today), ...payLines].join(" ");
}

/** The same for taking back a decision «Включить в зарплату» when the month has no saved sheet yet. */
export const DECISION_UNDO_NO_SHEET_TEXT = "Зарплата за этот месяц ещё не сохранена: урок выйдет из расчёта.";

/** The sheet the decision moves has its sum in the preview (the owner): then the estimate of the row is the same number and is not said again. */
export function previewNamesSheetSum(effects: { payroll: Array<{ freshAfter: number | null }> } | null | undefined): boolean {
  return Boolean(effects && effects.payroll.some((line) => line.freshAfter !== null));
}

// ── «Отменить решение» (Money-1 A3) ─────────────────────────────────────────────────────────────────────────
export const UNDO_DECISION_LABEL = "Отменить решение";
export const UNDO_DECISION_BUTTON = "Отменить решение";
/** UX pack №1: the window of taking back a decision - «Исключить урок из зарплаты?» for an included lesson, «Отменить решение «Не включать»?» for a lesson that was left out. */
export function undoDecisionTitle(money: OneOffMoney | null | undefined, teacherName?: string | null): string {
  if (money !== "paid") return "Отменить решение «Не включать»?";
  const genitive = genitiveShortName(teacherName);
  return genitive ? `Исключить урок из зарплаты ${genitive}?` : "Исключить урок из зарплаты преподавателя?";
}
export const UNDO_DECISION_NOTE = "Урок снова будет ждать решения «Включить в зарплату / Не включать» в «Заменах». Решить можно будет заново.";
export const UNDO_DECISION_TOAST = "Решение отменено: урок снова ждёт решения";
/** The decision of the lesson can be taken back: an additional lesson that was decided, by who has the money right; the server judges the month (409 `PERIOD_CLOSED`). */
export function canUndoDecision(lesson: Pick<LessonPurposeFields, "purpose" | "money"> | null | undefined, moneyRight: boolean): boolean {
  return moneyRight && lesson?.purpose === "extra" && (lesson.money === "paid" || lesson.money === "none");
}
export const DECISIONS_LOAD_ERROR_TEXT = "Не удалось загрузить уроки, которые ждут решения. Повторите попытку.";

/**
 * The toast after a decision (UX pack №1 / rule 4): ONE phrase - «Урок включён в зарплату Эргашева К.: +45 000 сум».  The sum is there for the owner when the month has a saved sheet that moved (the server's
 * `changedBy`); an administrator, or a month with no saved sheet, gets the phrase without a sum.  The next step (a closed month: «сохраните новую сумму») lives on the sheet and in the list, not in the toast.
 */
export function decisionToastText(decision: OneOffDecision, teacherName: string | null | undefined, changedBy?: number | null): string {
  const genitive = genitiveShortName(teacherName);
  const head = decision === "pay"
    ? (genitive ? `Урок включён в зарплату ${genitive}` : "Урок включён в зарплату преподавателя")
    : (genitive ? `Урок не включён в зарплату ${genitive}` : "Урок не включён в зарплату преподавателя");
  return typeof changedBy === "number" && changedBy !== 0 ? `${head}: ${formatSignedMoney(changedBy)}` : head;
}

/** The toast after taking a decision back: an included lesson leaves the pay («Урок исключён из зарплаты Эргашева К.: −45 000 сум»), a skipped one just waits again. */
export function undoToastText(money: OneOffMoney | null | undefined, teacherName: string | null | undefined, changedBy?: number | null): string {
  if (money !== "paid") return UNDO_DECISION_TOAST;
  const genitive = genitiveShortName(teacherName);
  const head = genitive ? `Урок исключён из зарплаты ${genitive}` : "Урок исключён из зарплаты преподавателя";
  return typeof changedBy === "number" && changedBy !== 0 ? `${head}: ${formatSignedMoney(changedBy)}` : head;
}

/** The question of the window of a decision (UX pack №1): «Включить урок в зарплату Эргашева К.?» / «Не включать урок в зарплату Эргашева К.?». */
export function decisionQuestion(item: Pick<OneOffDecisionItem, "teacher">, decision: OneOffDecision = "pay"): string {
  const genitive = genitiveShortName(item.teacher?.name);
  if (decision === "pay") return genitive ? `Включить урок в зарплату ${genitive}?` : "Включить урок в зарплату преподавателя?";
  return genitive ? `Не включать урок в зарплату ${genitive}?` : "Не включать урок в зарплату преподавателя?";
}

/**
 * «Права нет» that the server answered (403 MONEY_RIGHT_REQUIRED; #159 E7 / M2 tail) belongs to ONE reading of the profile: `lost.profile` is the `user` object it was answered for.  When the profile is read
 * again (the page is opened, «Обновить») it is a new object and the mark is forgotten - a right that came back brings the buttons and the counter back.  The buttons and the counter read THIS one answer.
 */
export function moneyRightLostFor(lost: { profile: unknown } | null, profile: unknown): boolean {
  return lost !== null && lost.profile === profile;
}

/** The counter of the tab and of the menu: the requests for a substitute plus the lessons that wait for a decision of money. */
export function waitingTotal(summary: { pendingTotal?: number; oneOffDecisionsTotal?: number; waitingTotal?: number } | null | undefined): number {
  const own = Number(summary?.waitingTotal);
  if (Number.isFinite(own) && own >= 0) return Math.floor(own);
  return Math.max(0, Math.floor(Number(summary?.pendingTotal) || 0)) + Math.max(0, Math.floor(Number(summary?.oneOffDecisionsTotal) || 0));
}

// ── the marks of a lesson: the schedule, the journal, the card of a student ───────────────────────────────

export interface PurposeMark {
  text: string;
  tone: "amber" | "blue" | "gray" | "violet" | "red";
  /** «Отработан → чт 06.11» leads to the make-up (the lesson in the journal of its group); the other marks are plain text. */
  href?: string;
  /** WHICH FIELD of the lesson the mark was made from: the journal decides the weight by it (and by the code `money`), never by the words. */
  source: "purpose" | "madeUp" | "money";
}

/** The groups of the role in the address: `/owner/groups`, `/admin/groups`, `/teacher/groups`; null for any other role (no link is offered, no role is guessed). */
export function groupsBaseOf(orgRole: string | null | undefined): string | null {
  return orgRole === "owner" || orgRole === "admin" || orgRole === "teacher" ? `/${orgRole}/groups` : null;
}

/** The lesson of a group in its journal: the very link of «Открыть журнал» of a lesson card (`?tab=attendance&month=&lesson=&date=`). */
export function lessonHref(groupsBase: string, groupId: string, lesson: { lessonId: string; date: string }): string {
  return `${groupsBase.replace(/\/+$/, "")}/${encodeURIComponent(groupId)}?tab=attendance&month=${lesson.date.slice(0, 7)}&lesson=${encodeURIComponent(lesson.lessonId)}&date=${lesson.date}`;
}

export interface PurposeLinkOptions {
  /** `groupsBaseOf(role)` of the viewer; with the group it makes «Отработан → …» a link. */
  groupsBase?: string | null;
  groupId?: string | null;
}

/**
 * «Отработка за пн 03.11» / «Дополнительный» + «без оплаты» / «оплата: не решено» / «оплачивается»; on a cancelled original «Отработан → чт 06.11».
 * The words of the money come from the server (they differ by role: LESSONS 45); a student never gets `money`, so no money chip appears for him.
 */
export function purposeMarks(lesson: LessonPurposeFields | null | undefined, link: PurposeLinkOptions = {}): PurposeMark[] {
  if (!lesson) return [];
  const marks: PurposeMark[] = [];
  const label = (lesson.purposeLabel ?? "").trim();
  if (label && lesson.purpose !== "moved") marks.push({ text: label, tone: lesson.purpose === "makeup" ? "blue" : "violet", source: "purpose" });
  const money = (lesson.moneyLabel ?? "").trim();
  if (money && lesson.money) marks.push({ text: money, tone: lesson.money === "wait" ? "amber" : "gray", source: "money" });
  const by = (lesson.madeUpBy?.label ?? "").trim();
  if (by) {
    const target = lesson.madeUpBy;
    const href = link.groupsBase && link.groupId && target?.lessonId && target.date ? lessonHref(link.groupsBase, link.groupId, { lessonId: target.lessonId, date: target.date }) : undefined;
    marks.push(href ? { text: by, tone: "blue", href, source: "madeUp" } : { text: by, tone: "blue", source: "madeUp" });
  }
  return marks;
}

/** The two lines of the card of a student's lesson (no money): the purpose and where the cancelled lesson was made up. */
export function studentPurposeText(lesson: LessonPurposeFields | null | undefined): string | null {
  const texts = purposeMarks({ ...lesson, money: null, moneyLabel: null }).map((mark) => mark.text);
  return texts.length ? texts.join(" · ") : null;
}
