/**
 * TEACHER-PAYROLL step 2 (screens): what the profile screen does with the remarks - which months may be written about, the lessons the window offers, where the trace of a remark stands.  Pure.
 * The words are the server's (`can_remark`, `remark_blocked_text`, `reason_text`); the sum of a lesson is the server's number in the money format of the screen - nothing is added up here (LESSONS 143).
 */
import { shiftMonthKey } from "./business-time";
import type { ProfileRemark } from "./lesson-remarks";
import { groupTitle, lessonStamp, newestFirst, type MyPayrollProfile } from "./my-payroll-profile";

/** The server takes remarks about the current and the previous month only (П2); `today` is the business day. */
export const canWriteAbout = (month: string, today: string): boolean => month === today.slice(0, 7) || month === shiftMonthKey(today.slice(0, 7), -1);

/** The key of a lesson of a remark: group + day + lesson (the server keeps `lesson_id` exactly as the profile gives it). */
export const lessonKey = (groupId: string, date: string, lessonId: string): string => `${groupId}|${date}|${lessonId}`;

export const NO_LESSON_VALUE = "__none__";
export const NO_LESSON_LABEL = "Урока нет в списке";
/** The hint of a lesson with no mark that the teacher can mark himself (the server's `can_mark`): he may not need the remark at all. */
export const CAN_MARK_HINT = "можно отметить самому";

export interface LessonChoice {
  /** `lessonKey` of the lesson; `NO_LESSON_VALUE` for «Урока нет в списке». */
  value: string;
  /** «Математика 7 · пн, 30.11 · 17:00» */
  label: string;
  /** The second line: where the lesson is now (the server's words) or the phrase why it cannot be chosen. */
  sublabel: string;
  disabled: boolean;
  groupId: string;
  date: string;
  lessonId: string;
}

/**
 * The lessons of the month of the profile - those in the sum (the lessons of the groups) and those that did not get in («Не вошли») - newest first, and «Урока нет в списке» last.
 * A lesson of a group with no `group_id` in the answer is not offered (without it the server cannot take the remark).
 */
export function lessonChoices(profile: Pick<MyPayrollProfile, "groups" | "notCounted">, formatSum: (value: number) => string): LessonChoice[] {
  const rows: Array<{ date: string; start: string | null; choice: LessonChoice }> = [];
  for (const group of profile.groups) {
    if (!group.groupId) continue;
    const title = groupTitle(group);
    for (const lesson of group.lessons) {
      const where = lesson.amount === null ? "в зарплате" : `в зарплате · ${formatSum(lesson.amount)}`;
      rows.push({ date: lesson.date, start: lesson.start, choice: {
        value: lessonKey(group.groupId, lesson.date, lesson.lessonId), label: `${title} · ${lessonStamp(lesson.date, lesson.start)}`, groupId: group.groupId, date: lesson.date, lessonId: lesson.lessonId,
        sublabel: lesson.canRemark ? where : lesson.remarkBlockedText ?? where, disabled: !lesson.canRemark,
      } });
    }
  }
  for (const item of profile.notCounted ?? []) {
    if (!item.groupId) continue;
    const reason = item.canMark ? `${item.reasonText} · ${CAN_MARK_HINT}` : item.reasonText;
    rows.push({ date: item.date, start: item.start, choice: {
      value: lessonKey(item.groupId, item.date, item.lessonId), label: `${groupTitle({ name: item.groupName, kind: item.kind, kindLabel: item.kindLabel })} · ${lessonStamp(item.date, item.start)}`, groupId: item.groupId, date: item.date, lessonId: item.lessonId,
      sublabel: item.canRemark ? reason : item.remarkBlockedText ?? reason, disabled: !item.canRemark,
    } });
  }
  const sorted = newestFirst(rows).map((row) => row.choice);
  return [...sorted, { value: NO_LESSON_VALUE, label: NO_LESSON_LABEL, sublabel: "", disabled: false, groupId: "", date: "", lessonId: "" }];
}

/** The key of the lesson of a remark; null for «Урока нет в списке». */
export const remarkLessonKey = (remark: Pick<ProfileRemark, "groupId" | "date" | "lessonId">): string | null =>
  remark.groupId && remark.date && remark.lessonId ? lessonKey(remark.groupId, remark.date, remark.lessonId) : null;

export interface RemarkPlacement {
  /** The remarks of the lessons the profile shows, by `lessonKey` (the trace under the lesson); newest first inside a lesson. */
  byLesson: Map<string, ProfileRemark[]>;
  /** The block «Замечания»: the remarks with no lesson and those whose lesson is not in the profile any more; newest first. */
  loose: ProfileRemark[];
}

/** Which remark stands under its lesson and which in the block at the bottom of the tab. */
export function placeRemarks(profile: Pick<MyPayrollProfile, "groups" | "notCounted" | "remarks">): RemarkPlacement {
  const shown = new Set<string>();
  for (const group of profile.groups) if (group.groupId) for (const lesson of group.lessons) shown.add(lessonKey(group.groupId, lesson.date, lesson.lessonId));
  for (const item of profile.notCounted ?? []) if (item.groupId) shown.add(lessonKey(item.groupId, item.date, item.lessonId));
  const byLesson = new Map<string, ProfileRemark[]>();
  const loose: ProfileRemark[] = [];
  const newest = [...profile.remarks].sort((a, b) => b.sentOn.localeCompare(a.sentOn));
  for (const remark of newest) {
    const key = remarkLessonKey(remark);
    if (key && shown.has(key)) byLesson.set(key, [...(byLesson.get(key) ?? []), remark]);
    else loose.push(remark);
  }
  return { byLesson, loose };
}

/** The first line of a remark of the block «Замечания»: «Урока нет в списке» or the group and the day of the snapshot. */
export function looseRemarkTitle(remark: Pick<ProfileRemark, "date" | "start" | "groupName">): string {
  if (!remark.date) return NO_LESSON_LABEL;
  return [remark.groupName, lessonStamp(remark.date, remark.start)].filter(Boolean).join(" · ");
}
