/**
 * DAYOFF-2А Э1: what the change «по вине центра → праздник» TAKES AWAY from the students (`removed`, `removed_total`, `removed_students` of the dry run of `PUT …/attendance/cancellation-kind`): the rows
 * «ученик → сумма» and the total, as the server counted them.  Pure: no React.
 * ONE reader of the answer of the window (`kindChangeView`): when the server changes the shape (`added` / `removed` as objects `{lines, total, students}`) only this file changes.
 */
import { issuedOfAnswer, type IssuedBlock } from "./issued-debt";

export const REMOVAL_TITLE = "Ученикам снимем перерасчёт";
export const REMOVAL_TOTAL_LABEL = "Всего";

export interface RemovalRow { studentId: string; name: string; amount: number }
export interface Removal { rows: RemovalRow[]; total: number }

/** The rows of the removal, or null when the server took nothing away (the window is then what it was). */
export function removalOf(answer: unknown): Removal | null {
  const source = (answer ?? {}) as { removed?: unknown; removed_total?: unknown };
  if (!Array.isArray(source.removed)) return null;
  const rows = (source.removed as Array<Record<string, unknown>>)
    .filter((row) => row && typeof row.name === "string" && Number(row.amount) > 0)
    .map((row) => ({ studentId: String(row.studentId ?? ""), name: String(row.name), amount: Number(row.amount) }));
  if (rows.length === 0) return null;
  const total = Number(source.removed_total);
  return { rows, total: Number.isFinite(total) && total > 0 ? total : rows.reduce((sum, row) => sum + row.amount, 0) };
}

/** What the window «Изменить причину» reads from the dry run of the change: the removal (rows + total) and the block «выдано».  The only place that knows the shape of that answer. */
export function kindChangeView(answer: unknown): { removal: Removal | null; issued: IssuedBlock | null } {
  return { removal: removalOf(answer), issued: issuedOfAnswer(answer) };
}
