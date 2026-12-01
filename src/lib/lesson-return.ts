/**
 * «Деньги-1» A2 (frontend): the words and rules of the two returns of a lesson that had begun:
 *  - «Вернуть урок» - a HELD lesson goes back to «не проведён» (`POST attendance/return`, a dry run first);
 *  - «Вернуть на отметку» - «Урока не было» said by mistake: the lesson is back in «Уроки без отметки» (`POST lessons/restore` for a lesson that has begun).
 * Both: the owner and an administrator with the money right, a reason, an open month of the teacher (the server answers 409 `PERIOD_CLOSED` otherwise).
 *
 * Pure: no React, no network.
 */
import { formatIsoDateLabel, formatWeekdayDate } from "./business-time";
import { formatMoney, REASON_MAX, REASON_MIN } from "./payments";

export const RETURN_LESSON_LABEL = "Вернуть урок";
export const RETURN_TO_REVIEW_LABEL = "Вернуть на отметку";
/** The line over a button that is off because the dry run was REFUSED (not because it is still counted): the reason is the sentence of the server above it. */
export const RETURN_REFUSED_WHY = "Сейчас это сделать нельзя — причина выше";
export const RETURN_REASON_LABEL = "Причина (обязательно)";
export const RETURN_REASON_PLACEHOLDER = "Например: нажали «Завершить» по ошибке, урока не было";
export const RETURN_REASON_HINT = "Причина и ваше имя останутся в журнале урока.";

/** What the return of a held lesson does, in one sentence (the numbers of money are the dry run's, under it). */
export const RETURN_LESSON_EXPLAIN = "Урок станет «не проведён»: отметки сохранятся, а завершить его можно будет заново. Пока он не завершён, он не списывается из пакетов учеников и не входит в зарплату преподавателя.";

export const RETURN_REVIEW_TITLE = "Вернуть урок на отметку?";
export const RETURN_REVIEW_EXPLAIN = "Урок снова появится в «Уроки без отметки»: отметьте на нём посещаемость или отмените его заново.";
/** UX pack №20: the dry run of the return says WHOSE recalculation for the cancelled lesson goes away and by how much (the money right only); the word of the dictionary is «перерасчёт». */
export const DEDUCTIONS_TITLE = "Ученикам снимем перерасчёт";

export interface DeductionLine {
  studentId: string;
  name: string;
  amount: number;
}

/** `deductions` of the answer of `lessons/restore` (dry or real): a row without a name or a positive sum is not a deduction. */
export function deductionsOf(answer: unknown): DeductionLine[] {
  const raw = (answer as { deductions?: unknown } | null | undefined)?.deductions;
  if (!Array.isArray(raw)) return [];
  const lines: DeductionLine[] = [];
  for (const item of raw) {
    const row = item as { studentId?: unknown; name?: unknown; amount?: unknown } | null;
    const amount = Number(row?.amount);
    const name = typeof row?.name === "string" ? row.name.trim() : "";
    if (name && Number.isFinite(amount) && amount > 0) lines.push({ studentId: String(row?.studentId ?? name), name, amount });
  }
  return lines;
}

export function deductionText(line: DeductionLine): string {
  return `${line.name} — ${formatMoney(line.amount)}`;
}

/** «Ученикам снимем перерасчёт: Нематов Жасур — 40 000 сум, Иванов Иван — 40 000 сум, всего 80 000 сум.» (one student: no «всего»). Empty list - "". */
export function deductionsSentence(lines: ReadonlyArray<DeductionLine>): string {
  if (lines.length === 0) return "";
  const total = lines.reduce((all, line) => all + line.amount, 0);
  return `${DEDUCTIONS_TITLE}: ${lines.map(deductionText).join(", ")}${lines.length > 1 ? `, всего ${formatMoney(total)}` : ""}.`;
}
/**
 * LESSON-TAILS Э4: when the dry run moves NO money the common «Деньги не изменятся» says too little: the person asks «а ученики? а зарплата?».  The two windows say what stays
 * (the screen's own sentence for the case «the block is empty», the numbers stay the server's): ONE sentence in both windows - what the window says about the pay is said by the server's block and the line of the pay (LESSON-TAILS ЭФ10).
 */
export const RETURN_REVIEW_NONE_TEXT = "Счета учеников и сохранённые ведомости не изменятся.";
export const RETURN_REVIEW_PAY = "В зарплату преподавателя урок войдёт, когда его проведут.";

export function validateReturnReason(reason: string | null | undefined): string | null {
  const text = (reason ?? "").trim();
  if (text.length < REASON_MIN) return `Укажите причину (не короче ${REASON_MIN} символов)`;
  if (text.length > REASON_MAX) return `Причина не длиннее ${REASON_MAX} символов`;
  return null;
}

/**
 * FRONT-TAILS-2 Г2: WHICH lesson the window of a return is about, under its title: «Математика · вт, 8 декабря · 12:47–12:52» (no time - without it; no name - without it).  THE one function of the sheet of a lesson,
 * the journal and the page «Замены»: all three windows build the line here; FIX1 7: a window that has the day in its title («Вернуть урок вт, 8 декабря?») says «Математика · 12:47–12:52» (`withDay = false`).
 */
export function returnLessonSubtitle(title: string | null | undefined, lessonDate: string, startTime?: string | null, endTime?: string | null, withDay = true): string {
  // the window «Вернуть урок …?» has the day in its title already: its line says the group and the time (`withDay = false`); «Вернуть на отметку?» has no day in the title - its line has it
  const day = withDay ? formatIsoDateLabel(lessonDate, { weekday: "short", day: "numeric", month: "long" }).replace(".", "") : "";
  const time = startTime && endTime ? `${startTime}–${endTime}` : "";
  return [title?.trim() ?? "", day, time].filter(Boolean).join(" · ");
}

export function returnTitle(lessonDate: string): string {
  return `Вернуть урок ${formatWeekdayDate(lessonDate)}?`;
}

/** The toast after the return of a held lesson; `changed: false` is a repeat (the lesson was not held any more). */
export function returnDoneText(lessonDate: string, changed: boolean): string {
  const day = formatWeekdayDate(lessonDate);
  return changed ? `Урок ${day} возвращён: он снова не проведён` : `Урок ${day} уже не проведён`;
}

export function returnReviewDoneText(lessonDate: string): string {
  return `Урок ${formatWeekdayDate(lessonDate)} возвращён в «Уроки без отметки»`;
}

/** A lesson cancelled that has begun and can go back to the review: not the original of a move.  DAYOFF-2А Э3: a lesson of a LIVE day off offers it too - the server answers `RESTORE_DAY_OFF` in its own words (no «Повторить») and the window says it. */
export function canReturnToReview(input: {
  moneyRight: boolean;
  archived: boolean;
  state: string;
  /** The lesson has begun (a future one goes back to the schedule - `canRestoreLesson`). */
  started: boolean;
  moved?: boolean;
  cancelKind?: string | null;
}): boolean {
  if (!input.moneyRight || input.archived) return false;
  if (input.state !== "cancelled" || !input.started) return false;
  return !input.moved;
}

/** A held lesson that can go back to «не проведён»: the money right, an active group. */
export function canReturnHeld(input: { moneyRight: boolean; archived: boolean; state: string }): boolean {
  return input.moneyRight && !input.archived && input.state === "completed";
}

/** The reasons the owner reads of the refusals of a return in the words of the screen; the server's own sentence where it has one. */
export function returnErrorText(error: unknown, fallback = "Не удалось вернуть урок. Данные не изменены."): string {
  const code = (error as { code?: unknown } | null | undefined)?.code;
  const message = error instanceof Error ? error.message.trim() : "";
  if (code === "LESSON_NOT_HELD") return message || "Проведённого урока нет: возвращать нечего. Обновите страницу";
  // R3 #11: the lesson was changed after the window read it - the window has read it again
  if (code === "ATTENDANCE_CONFLICT") return `${(message || "Отметки урока уже изменили. Обновите страницу").replace(/[.\s]+$/, "")}. Мы прочитали урок заново: проверьте последствия и нажмите ещё раз.`;
  return message || fallback;
}
