/**
 * ALGO-100 «Нет отметки»: the journal says, for a lesson that was started without him, who was in the group by the rule (`rosterLateStudents[lesson key] = [{studentId, hint}]`).  The hint is the server's words
 * (by the rights of the viewer); the screen does not compose it.  A field that is not what the contract says is no late student.
 */
export interface LateMark { studentId: string; hint: string | null }

export function lateMarkOf(journal: { rosterLateStudents?: unknown } | null | undefined, lessonKey: string, studentId: string): LateMark | null {
  const all = journal?.rosterLateStudents;
  if (!all || typeof all !== "object" || Array.isArray(all)) return null;
  const list = (all as Record<string, unknown>)[lessonKey];
  if (!Array.isArray(list)) return null;
  for (const item of list) {
    if (item && typeof item === "object" && (item as { studentId?: unknown }).studentId === studentId) {
      const hint = (item as { hint?: unknown }).hint;
      return { studentId, hint: typeof hint === "string" && hint.trim() !== "" ? hint : null };
    }
  }
  return null;
}

/** The cell of a student who was in the group but not in the roster of the lesson: amber dashed «Нет отметки» (the mark of the lesson he can still get). */
export const LATE_CELL_LABEL = "Нет отметки";
export const LATE_CELL_CLASS = "border-dashed border-amber-300 bg-white text-amber-800";
