/**
 * LEDGER-FREEZE Б3 (screens, Э4): a student of a pack cannot be taken out of a group (left / archived / transferred) while a lesson that has begun is not marked.  The server says it in ONE form: the probe of the leave, the archive and the
 * transfer answers 200 with `lessonNotMarked`, the save answers 409 `LESSON_NOT_MARKED` with the same fields.  The sentence is the server's (`message`); the screen adds only the way to the place where the lesson is marked.  Pure: no React.
 */
import { journalHref } from "./open-lessons";
import { formatDayMonthRu } from "./business-time";

export const LESSON_NOT_MARKED_CODE = "LESSON_NOT_MARKED";

export interface UnmarkedLesson {
  groupId: string;
  groupName: string;
  lessonId: string;
  /** `YYYY-MM-DD` */
  lessonDate: string;
  startTime: string;
  endTime: string;
}

export interface LessonNotMarked {
  /** The server's sentence («Сначала отметьте урок чт 12.11 — затем уберите ученика»). */
  message: string;
  /** The earliest unmarked lesson of the first student. */
  lesson: UnmarkedLesson;
  /** How many MORE unmarked lessons the student has (0: exactly one). */
  more: number;
  students: Array<{ studentId: string; studentName: string; membershipId: string; lesson: UnmarkedLesson; more: number }>;
}

const WEEKDAYS = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"];
const text = (value: unknown): string => (typeof value === "string" ? value : "");

function lessonOf(value: unknown): UnmarkedLesson | null {
  const raw = value as Record<string, unknown> | null | undefined;
  if (!raw || typeof raw !== "object" || !/^\d{4}-\d{2}-\d{2}$/.test(text(raw.lessonDate)) || text(raw.groupId) === "") return null;
  return { groupId: text(raw.groupId), groupName: text(raw.groupName), lessonId: text(raw.lessonId), lessonDate: text(raw.lessonDate), startTime: text(raw.startTime), endTime: text(raw.endTime) };
}

/** The block as the server sent it (the probe's `lessonNotMarked`, the `detail` of a 409), or null when there is none / it is not of this shape (checked field by field, never assumed). */
export function lessonNotMarkedOf(value: unknown): LessonNotMarked | null {
  const raw = value as Record<string, unknown> | null | undefined;
  if (!raw || typeof raw !== "object") return null;
  const lesson = lessonOf(raw.lesson);
  if (!lesson || text(raw.message).trim() === "") return null;
  const students = Array.isArray(raw.students) ? (raw.students as unknown[]).flatMap((item) => {
    const entry = item as Record<string, unknown> | null;
    const own = lessonOf(entry?.lesson);
    return entry && own ? [{ studentId: text(entry.studentId), studentName: text(entry.studentName), membershipId: text(entry.membershipId), lesson: own, more: Number(entry.more) > 0 ? Math.floor(Number(entry.more)) : 0 }] : [];
  }) : [];
  return { message: text(raw.message).trim(), lesson, more: Number(raw.more) > 0 ? Math.floor(Number(raw.more)) : 0, students };
}

/** The refusal of a SAVE (409 `LESSON_NOT_MARKED`), or null for any other failure. */
export function lessonNotMarkedOfError(error: unknown): LessonNotMarked | null {
  const failure = error as { status?: unknown; code?: unknown; detail?: unknown } | null | undefined;
  if (!failure || failure.code !== LESSON_NOT_MARKED_CODE) return null;
  return lessonNotMarkedOf(failure.detail);
}

/** «чт 12.11»: the weekday of the date as it is (no timezone drift: the calendar day is read as UTC). */
export function lessonDayLabel(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${WEEKDAYS[new Date(Date.UTC(year, month - 1, day)).getUTCDay()]} ${formatDayMonthRu(isoDate)}`;
}

/** «Открыть урок чт 12.11» for exactly one unmarked lesson; «Уроки без отметки» when there are more (the way is the journal of the group at the month of the first one). */
export function openLessonLabel(value: Pick<LessonNotMarked, "lesson" | "more" | "students">): string {
  return value.more >= 1 || value.students.length > 1 ? "Уроки без отметки" : `Открыть урок ${lessonDayLabel(value.lesson.lessonDate)}`;
}

/** Where the button leads: the lesson itself (one), the journal of the group at the month of the first unmarked one (several). */
export function lessonNotMarkedHref(groupsBasePath: string, value: Pick<LessonNotMarked, "lesson" | "more" | "students">): string {
  const several = value.more >= 1 || value.students.length > 1;
  return journalHref(groupsBasePath, { groupId: value.lesson.groupId, lessonDate: value.lesson.lessonDate, ...(several ? {} : { lessonId: value.lesson.lessonId }) });
}
