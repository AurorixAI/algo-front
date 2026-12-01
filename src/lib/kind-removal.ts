/**
 * DAYOFF-2А Э1: what the change «по вине центра → праздник» TAKES AWAY from the students (`removed: {lines, total, students}` of the dry run of `PUT …/attendance/cancellation-kind`): the rows
 * «ученик → сумма» (in the order of the server: by name), the total and the number of students, as the server counted them.  Pure: no React.
 * ONE reader of the answer of the window (`kindChangeView`): when the server changes the shape only this file and `recalcSideOf` change.
 */
import { issuedOfAnswer, type IssuedBlock } from "./issued-debt";
import { DEDUCTIONS_TITLE, type DeductionLine } from "./lesson-return";
import { recalcSideOf } from "./lesson-rules";
import { formatMoney, tidyMoneyText } from "./money-format";
import { pluralRu } from "./plural";

/** ONE title in every window of the package (the dry run of the change of the kind, «Вернуть урок», «Вернуть на отметку»): no «за этот урок». */
export const REMOVAL_TITLE = DEDUCTIONS_TITLE;
export const REMOVAL_TOTAL_LABEL = "Всего";

export interface RemovalRow { studentId: string; name: string; amount: number }
export interface Removal { rows: RemovalRow[]; total: number; students: number }

/** The rows of the removal, or null when the server took nothing away (the window is then what it was). */
export function removalOf(answer: unknown): Removal | null {
  const side = recalcSideOf((answer as { removed?: unknown } | null | undefined)?.removed);
  if (!side || side.lines.length === 0) return null;
  return { rows: side.lines, total: side.total, students: side.students };
}

/** The deductions of `lessons/restore` (a list, no total of its own) as the same removal: the sum of the rows, the number of rows. */
export function removalOfDeductions(lines: ReadonlyArray<DeductionLine>): Removal | null {
  if (lines.length === 0) return null;
  return { rows: lines.map((line) => ({ studentId: line.studentId, name: line.name, amount: line.amount })), total: lines.reduce((all, line) => all + line.amount, 0), students: lines.length };
}

/** The line over the rows: «Ученикам снимем перерасчёт» + the sum + the number («150 000 сум · 3 ученика»); the sum is one word (non-breaking spaces). */
export function removalSummary(removal: Pick<Removal, "total" | "students">): { title: string; total: string; students: string } {
  return { title: `${REMOVAL_TITLE}:`, total: formatMoney(removal.total), students: `${removal.students} ${pluralRu(removal.students, "ученик", "ученика", "учеников")}` };
}

/** What the window «Изменить причину» reads from the dry run of the change: the removal (rows + total) and the block «выдано».  The only place that knows the shape of that answer. */
export function kindChangeView(answer: unknown): { removal: Removal | null; issued: IssuedBlock | null } {
  return { removal: removalOf(answer), issued: issuedOfAnswer(answer) };
}

/** The server's sentence for the kind «по вине центра» (`centre_text` of the dry run), the sums with non-breaking spaces; null when the answer has none. */
export function centreTextOf(answer: unknown): string | null {
  const text = (answer as { centre_text?: unknown } | null | undefined)?.centre_text;
  return typeof text === "string" && text.trim() ? tidyMoneyText(text.trim()) : null;
}

/** FRONT-TAILS-2 FIX2: does the dry run name a SUM of its own (credited `added.total` or taken `removed.total` above zero)?  Then the window already says what changes, in the server's words. */
export function namesSums(answer: unknown): boolean {
  const a = answer as { added?: { total?: unknown }; removed?: { total?: unknown } } | null | undefined;
  return [a?.added?.total, a?.removed?.total].some((total) => typeof total === "number" && total > 0);
}
