/**
 * Pure rules for the attendance journal and the "excused absences" page.
 * No React (only the pure business-time helpers), so node:test can load this file directly.
 */

import { MONTHS_NOMINATIVE_CAP } from "./ru-calendar";
import { EXCUSE_REVIEW_LABEL, MARK_CELL_LABEL } from "./attendance-marks";
import { addIsoDays, daysBetweenInclusive, formatBusinessDateTime } from "./business-time";
import { reasonProblemFor } from "./reason-rules";
import { lessonWindowLock, type LessonWindowFlags } from "./ops-errors";

export type AdminLessonAction =
  | "reconcile"      // "Отметить посещаемость" - forgotten past lesson
  | "cancel_missed"  // "Урока не было"
  | "finish"         // "Завершить урок"
  | "correct"        // "Исправить отметки"
  | "return"         // "Вернуть урок" (Money-1 A2): a held lesson goes back to «не проведён»
  | "return_review"  // "Вернуть на отметку" (Money-1 A2): «Урока не было» said by mistake for a lesson that has begun
  | "withdraw"       // "Отозвать отмену" (LESSON-RULES): the AUTHOR takes back his waiting cancellation, where the server says `canWithdraw`
  | "decide_waiting" // "Решить" (LESSON-RULES): the cancellation of a past lesson waits for the owner - the same window of three outcomes as in «Замены»
  | "undo_decision"; // "Отменить решение об оплате" (Money-1 A3): the decision on an additional lesson is taken back

export const CORRECTION_REASON_MIN = 10;
export const CORRECTION_REASON_MAX = 500;
export const REVIEW_NOTE_MAX = 500;

export const EXCUSE_FILE_MAX_BYTES = 2 * 1024 * 1024;
export const EXCUSE_FILE_MAX_COUNT = 3;
export const EXCUSE_IMAGE_MAX_SIDE = 1600;
export const EXCUSE_IMAGE_JPEG_QUALITY = 0.85;

/** What the viewer may do with MONEY (Money-1 A4, I-6): the owner and an administrator the owner allowed payments (`canManageMoney`); the journal passes it, an absent flag is no right. */
export interface AdminActionRights {
  moneyRight: boolean;
  /** How a cancelled lesson was cancelled as the journal sends it (`centre` | `holiday` | `day_off`). */
  cancelKind?: string | null;
  /** A cancelled ORIGINAL of a move (the lesson went to another date): it is not returned. */
  moved?: boolean;
  /** An additional lesson whose payment was decided (`canUndoDecision`): the decision can be taken back. */
  undoDecision?: boolean;
  /**
   * The lesson of TODAY has begun (its start time has passed in business time: `lessonHasStarted`).  A cancelled lesson of today that has begun is a mistaken «Урока не было» and goes back to the review
   * as well as one of an earlier day; the server tells them apart by the start of the lesson, not by the date (`restore_lesson`: `starts_at <= now`).  Absent: not known - today stays «not yet».
   */
  started?: boolean;
  /** The server's word for THIS lesson (`canWithdraw`): the viewer wrote the waiting cancellation and may take it back; only `true` offers «Отозвать отмену». */
  canWithdraw?: boolean | null;
}

/**
 * Which administrator actions the journal column of one lesson offers.
 * `state` is the server status of the concrete lesson ("scheduled" when no row
 * exists yet); `date` and `today` are YYYY-MM-DD business dates.
 *
 * - past + never started (scheduled)  -> reconcile (the money right: it says who taught, a lesson paid to a teacher) / cancel_missed
 * - past + in_progress (forgotten)    -> finish (+ cancel is not offered: marks exist)
 * - today + in_progress               -> finish
 * - completed                         -> correct / return (the money right: a held lesson is money of the students and of the teacher)
 * - cancelled before today, or today and begun -> return_review (the money right; not the original of a move; a live day off does not change it); a cancelled lesson that has not begun is taken back from the schedule
 * - future, today-not-started         -> nothing
 */
export function lessonAdminActions(state: string, date: string, today: string, rights: AdminActionRights): AdminLessonAction[] {
  if (state === "completed") return rights.moneyRight ? ["correct", "return", ...(rights.undoDecision ? ["undo_decision" as const] : [])] : [];
  if (state === "cancelled") {
    // LESSON-RULES: a cancellation that waits for the owner is decided (the window has «Урок был» inside), not «returned» or «changed»; only the money right decides
    if (rights.cancelKind === "unconfirmed") return rights.moneyRight ? ["decide_waiting", ...(rights.canWithdraw === true ? ["withdraw" as const] : [])] : rights.canWithdraw === true ? ["withdraw"] : [];
    const begun = date < today || (date === today && rights.started === true);
    // DAYOFF-2А ЭФ11: ONE rule with the sheet of the lesson - a lesson that has begun goes back to the review even when a LIVE day off cancelled it (the server releases the line, the day off stays for the rest); one to come is given back by the day off itself
    return rights.moneyRight && begun && !rights.moved ? ["return_review"] : [];
  }
  if (date > today) return [];
  if (state === "in_progress") return ["finish"];
  if (state === "scheduled" && date < today) return rights.moneyRight ? ["reconcile", "cancel_missed"] : ["cancel_missed"];
  return [];
}

/**
 * Money-1 A5: the teacher of a lesson corrects the marks of his OWN held lesson within the window of the centre, while the month is open, with a reason (the server judges the month and the days:
 * LESSON_TOO_OLD, PERIOD_CLOSED).  The journal offers the one action «Исправить отметки»; nothing else of the administrator's menu.
 */
export function lessonTeacherActions(state: string, own: boolean, flags?: (LessonWindowFlags & { canWithdraw?: boolean | null }) | null): AdminLessonAction[] {
  // the waiting cancellation he wrote: the server says whether he may take it back (the window and the month are judged there)
  if (state === "cancelled" && flags?.canWithdraw === true) return ["withdraw"];
  // LESSON-RULES C10: the server marks every lesson (`canActSelf`, `monthClosed`): a lesson he may not act on offers nothing; without flags the action is offered and the server judges
  if (lessonWindowLock(flags)) return [];
  return state === "completed" && own ? ["correct"] : [];
}

/** null when the lesson can be finished, otherwise the hint to show. */
export function finishBlockedHint(markedCount: number, rosterCount: number): string | null {
  const left = Math.max(rosterCount - markedCount, 0);
  return left > 0 ? `Отметьте всех: осталось ${left}` : null;
}

/** Reason for correcting a completed lesson: trimmed 10..500 characters. */
export function validateCorrectionReason(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  if (text.length < CORRECTION_REASON_MIN) return `Укажите причину исправления (не короче ${CORRECTION_REASON_MIN} символов)`;
  if (text.length > CORRECTION_REASON_MAX) return `Причина не длиннее ${CORRECTION_REASON_MAX} символов`;
  return null;
}

export { formatDateRu } from "./business-time";

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/**
 * ISO timestamp -> "ДД.ММ.ГГГГ ЧЧ:ММ" on the business clock (Asia/Tashkent).
 * The server sends naive timestamps that are ALREADY Tashkent wall time, so they
 * are shown as written; only a value with an explicit zone is converted.
 */
export function formatDateTimeRu(value: string | null | undefined): string {
  if (!value) return "";
  const naive = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(value);
  if (naive && !/(Z|[+-]\d{2}:?\d{2})$/.test(value)) {
    return `${naive[3]}.${naive[2]}.${naive[1]} ${naive[4]}:${naive[5]}`;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : formatBusinessDateTime(date);
}

/** `not_required`: the lesson fell on a pause of the student, the excuse is closed by the server (LOGIC-A). */
export type ExcuseStatus = "pending" | "confirmed" | "rejected" | "not_required";

/** «Не требуется (пауза)» and the server's refusal of an excuse on a pause day (422 `EXCUSE_ON_PAUSE`). */
export const EXCUSE_NOT_REQUIRED_LABEL = "Не требуется (пауза)";
export const EXCUSE_ON_PAUSE_TEXT = "Не требуется: ученик на паузе";

export interface ExcuseCellView {
  label: string;
  tone: "pending" | "confirmed" | "rejected" | "plain";
}

/** Journal cell text and tone for an "excused" mark by the review status (whole words, see `attendance-marks`). */
export function excuseCellView(status: ExcuseStatus | null | undefined): ExcuseCellView {
  if (status === "not_required") return { label: EXCUSE_NOT_REQUIRED_LABEL, tone: "plain" };
  if (status === "confirmed" || status === "rejected" || status === "pending") {
    return { label: EXCUSE_REVIEW_LABEL[status], tone: status };
  }
  return { label: MARK_CELL_LABEL.excused, tone: "plain" };
}

/** Scale (width, height) so that the longer side is at most `maxSide`; never upscales. */
export function fitWithin(width: number, height: number, maxSide = EXCUSE_IMAGE_MAX_SIDE): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 0, height: 0 };
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width: Math.round(width), height: Math.round(height) };
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export type ExcuseFileKind = "image" | "pdf";

export interface ExcuseFileCheck {
  ok: boolean;
  kind?: ExcuseFileKind;
  error?: string;
}

/**
 * Client-side pre-check of a file picked for a certificate.  The server
 * re-checks the signature bytes; this only avoids pointless uploads.
 * `currentCount` is how many files the excuse already has.
 */
export function checkExcuseFile(
  file: { name: string; type: string; size: number },
  currentCount: number,
): ExcuseFileCheck {
  if (currentCount >= EXCUSE_FILE_MAX_COUNT) {
    return { ok: false, error: `К справке можно приложить не более ${EXCUSE_FILE_MAX_COUNT} файлов` };
  }
  const type = (file.type || "").toLowerCase();
  const name = (file.name || "").toLowerCase();
  const isPdf = type === "application/pdf" || (!type && name.endsWith(".pdf"));
  const isImage = type === "image/jpeg" || type === "image/png" || type === "image/webp"
    || type === "image/heic" || type === "image/heif"
    || (!type && /\.(jpe?g|png|webp|heic|heif)$/.test(name));
  if (!isPdf && !isImage) return { ok: false, error: "Допустимы только фото (JPEG, PNG) и PDF" };
  // Images are shrunk before upload, so only a PDF is limited by its raw size.
  if (isPdf && file.size > EXCUSE_FILE_MAX_BYTES) {
    return { ok: false, error: "PDF больше 2 МБ. Уменьшите файл или приложите фото" };
  }
  return { ok: true, kind: isPdf ? "pdf" : "image" };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} МБ`;
}

export type AttendanceMarks = Record<string, string>;

export interface CorrectionChange {
  studentId: string;
  from: string;
  to: string;
}

/** Student marks that differ between the saved lesson and the edited copy. */
export function diffAttendance(before: AttendanceMarks, after: AttendanceMarks): CorrectionChange[] {
  const ids = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changes: CorrectionChange[] = [];
  ids.forEach((studentId) => {
    const from = before[studentId] ?? "";
    const to = after[studentId] ?? "";
    if (from !== to) changes.push({ studentId, from, to });
  });
  return changes;
}

/**
 * excuseReasons to send with a save: only students who are `excused` now and
 * either had no excuse yet or got a different reason.  A student whose mark is
 * unchanged keeps the server record untouched.
 */
export function collectExcuseReasons(
  records: AttendanceMarks,
  reasons: Record<string, string>,
  existing: Record<string, { reason: string }> | undefined,
): Record<string, string> {
  const result: Record<string, string> = {};
  Object.keys(records).forEach((studentId) => {
    if (records[studentId] !== "excused") return;
    const reason = (reasons[studentId] ?? "").trim();
    const current = existing?.[studentId];
    if (!current || (reason && reason !== current.reason.trim())) {
      if (reason) result[studentId] = reason;
    }
  });
  return result;
}

/** First problem preventing a save: an excused mark without a valid reason. */
export function firstMissingExcuseReason(
  records: AttendanceMarks,
  reasons: Record<string, string>,
  existing: Record<string, { reason: string }> | undefined,
): { studentId: string; error: string } | null {
  for (const studentId of Object.keys(records)) {
    if (records[studentId] !== "excused") continue;
    const typed = (reasons[studentId] ?? "").trim();
    const effective = typed || existing?.[studentId]?.reason || "";
    const error = reasonProblemFor("excuse", effective);
    if (error) return { studentId, error };
  }
  return null;
}

export const EXCUSE_MAX_PERIOD_DAYS = 93;

/** First and last day (YYYY-MM-DD) of the month that contains `today`. */
export function monthRangeOf(today: string): { from: string; to: string } {
  const match = /^(\d{4})-(\d{2})/.exec(today);
  if (!match) return { from: today, to: today };
  const year = Number(match[1]);
  const month = Number(match[2]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${match[1]}-${match[2]}-01`, to: `${match[1]}-${match[2]}-${pad(lastDay)}` };
}

/** null when the period is acceptable for the list endpoint, otherwise the text to show. */
export function validateExcusePeriod(from: string, to: string): string | null {
  if (!addIsoDays(from, 0) || !addIsoDays(to, 0)) return "Укажите даты периода";
  const days = daysBetweenInclusive(from, to);
  if (days < 1) return "Дата «по» раньше даты «с»";
  if (days > EXCUSE_MAX_PERIOD_DAYS) {
    return `Период не может быть длиннее ${EXCUSE_MAX_PERIOD_DAYS} дней`;
  }
  return null;
}

export interface CorrectionChangeEx extends CorrectionChange {
  /** "excused" stays "excused", only the reason text was edited. */
  reasonChanged: boolean;
}

/**
 * Changes of a correction: every differing mark, plus an "excused" mark whose
 * reason was edited (the mark itself is unchanged).
 */
export function diffCorrection(
  before: AttendanceMarks,
  after: AttendanceMarks,
  reasons: Record<string, string>,
  existing: Record<string, { reason: string }> | undefined,
): CorrectionChangeEx[] {
  const result: CorrectionChangeEx[] = diffAttendance(before, after).map((change) => ({ ...change, reasonChanged: false }));
  const changed = new Set(result.map((change) => change.studentId));
  Object.keys(after).forEach((studentId) => {
    if (changed.has(studentId) || after[studentId] !== "excused" || before[studentId] !== "excused") return;
    const typed = (reasons[studentId] ?? "").trim();
    const current = (existing?.[studentId]?.reason ?? "").trim();
    if (typed && typed !== current) {
      result.push({ studentId, from: "excused", to: "excused", reasonChanged: true });
    }
  });
  return result;
}

export interface CorrectionWarning {
  studentId: string;
  text: string;
}

export const WARN_EXCUSE_REMOVED = "Подтверждение пропуска и прикреплённые справки будут удалены";
export const WARN_EXCUSE_REPENDING = "Пропуск вернётся на подтверждение";

/**
 * Warnings for the correction dialog.  `excuses` is the server state of the
 * lesson: status and has_files of every existing excuse.
 */
export function correctionWarnings(
  changes: CorrectionChangeEx[],
  excuses: Record<string, { status: string; has_files?: boolean }> | undefined,
): CorrectionWarning[] {
  const warnings: CorrectionWarning[] = [];
  changes.forEach((change) => {
    const excuse = excuses?.[change.studentId];
    if (!excuse) return;
    if (change.from === "excused" && change.to !== "excused") {
      if (excuse.status !== "pending" || excuse.has_files) {
        warnings.push({ studentId: change.studentId, text: WARN_EXCUSE_REMOVED });
      }
    } else if (change.reasonChanged && excuse.status !== "pending") {
      warnings.push({ studentId: change.studentId, text: WARN_EXCUSE_REPENDING });
    }
  });
  return warnings;
}

/** Students of the frozen roster (or of the fallback list) and how many of them are marked. */
export function rosterProgress(
  rosterIds: string[] | null | undefined,
  fallbackIds: string[],
  records: Record<string, string> | undefined,
): { rosterCount: number; markedCount: number } {
  const ids = Array.isArray(rosterIds) ? rosterIds : fallbackIds;
  const unique = Array.from(new Set(ids));
  return {
    rosterCount: unique.length,
    markedCount: unique.filter((id) => Boolean(records?.[id])).length,
  };
}

type RecordsByLesson = Record<string, Record<string, string>>;

/**
 * Records after a (non-quiet) reload: everything the server returned, except
 * that a lesson with unsent or in-flight marks keeps its local records, so a
 * month/group switch cannot erase them.
 */
export function mergeLoadedRecords<T extends string>(
  loaded: Record<string, Record<string, T>> | undefined,
  local: Record<string, Record<string, T>>,
  pendingKeys: string[],
): Record<string, Record<string, T>> {
  const merged: Record<string, Record<string, T>> = { ...(loaded || {}) };
  pendingKeys.forEach((key) => {
    if (local[key]) merged[key] = local[key];
  });
  return merged;
}

/**
 * Records a queued save of lesson `key` may send: a copy of that lesson's own
 * local records, or null when they are unknown.  A save is never sent with an
 * empty object made up on the spot or with another lesson's marks.
 */
export function recordsForSave<T extends string>(
  drafts: Record<string, Record<string, T>>,
  key: string,
): Record<string, T> | null {
  const own = drafts[key];
  return own ? { ...own } : null;
}

/** Keys of lessons that still have queued or in-flight saves. */
export function pendingLessonKeys(pending: Record<string, number>): string[] {
  return Object.keys(pending).filter((key) => pending[key] > 0);
}


/** "2026-10" for a YYYY-MM-DD date. */
export function monthOf(isoDate: string): string {
  return /^(\d{4}-\d{2})/.exec(isoDate)?.[1] ?? isoDate;
}

/** "2026-10" -> "Октябрь 2026". */
export function monthLabelRu(month: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(month);
  if (!match) return month;
  return `${MONTHS_NOMINATIVE_CAP[Number(match[2]) - 1] ?? match[2]} ${match[1]}`;
}
