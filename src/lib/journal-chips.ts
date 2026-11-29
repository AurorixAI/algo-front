/**
 * The chips in the head of a column of the group journal (UX pack №26, LESSON-TAILS Э8): at most TWO - the ones that matter most - the rest is behind «ещё N» (a hint with their words).  The order of weight:
 * (1) what asks for an ACTION (the waiting request «Ждёт замены» / «Вы запросили замену», the money «ждёт решения» / «решите после урока» / «решит владелец») →
 * (2) the state of the lesson («Урок перенесён на …», «Урок отменён») → (3) the exception of the pay («не входит в зарплату»: money outweighs the words about the kind) →
 * (4) the kind of the lesson («Дополнительный», «Отработка …», «Отработан → …») → (5) who held it («Замена: …») → (6) «исправлен» → (7) «задним числом».
 * What is the USUAL case is not a chip of the head: the money of an additional lesson that is IN the salary (`money === "paid"`) - the schedule and the cards of the lesson still say it.
 * Pure: no React; every decision is made on the CODE of the server (`money`, the kind of the mark), never on its words.
 */
import type { StoredCancellationKind } from "./payf";
import type { LessonMark } from "./substitutions";
import { lessonMarks } from "./substitutions";
import { purposeMarks, type LessonPurposeFields } from "./one-off";
import type { SubstitutionOutcome, SubstitutionRequestMark } from "./substitution-types";

export const JOURNAL_HEAD_CHIPS_MAX = 2;

/** The marks of one lesson by their weight (see above); `payment` = the exceptions of the pay (the usual «входит в зарплату» is not among them). */
export interface HeaderMarkGroups {
  action: LessonMark[];
  state: LessonMark[];
  kind: LessonMark[];
  payment: LessonMark[];
}

export interface HeaderChipPlan {
  marks: LessonMark[];
  teacher: boolean;
  correction: boolean;
  backdated: boolean;
  /** The words of the chips that did not fit («Замена: Иванов И.», «исправлен»…): the hint «ещё N». */
  hidden: string[];
}

/**
 * Sorts the marks of a lesson into the groups of the weight.  The marks of the request and of the outcome come from `lessonMarks` (asked apart: the request is an action, the outcome is a state);
 * the marks of the purpose come from `purposeMarks` (not changed) and are told by WHICH FIELD of the lesson they were made from: `purposeLabel` / `madeUpBy` = the kind, `moneyLabel` = the money,
 * whose CODE (`money`) decides: `wait` asks for an action, `paid` is the usual case (dropped), `none` is an exception of the pay.
 */
export function headerMarkGroups(input: {
  request: SubstitutionRequestMark | null | undefined;
  outcome: SubstitutionOutcome | null | undefined;
  lesson: LessonPurposeFields | null | undefined;
  manager: boolean;
  link?: { groupsBase?: string | null; groupId?: string | null };
}): HeaderMarkGroups {
  const groups: HeaderMarkGroups = { action: [], state: [], kind: [], payment: [] };
  groups.action.push(...lessonMarks(input.request, null, { manager: input.manager }));
  groups.state.push(...lessonMarks(null, input.outcome, { manager: input.manager }));
  const lesson = input.lesson;
  for (const mark of purposeMarks(lesson, input.link ?? {})) {
    if (mark.source === "money" && lesson?.money) {
      if (lesson.money === "wait") groups.action.push(mark);
      else if (lesson.money !== "paid") groups.payment.push(mark);
      continue;
    }
    groups.kind.push(mark);
  }
  return groups;
}

export function headerChipPlan(input: HeaderMarkGroups & { teacherLabel: string | null; correctionLabel: string | null; backdatedLabel: string | null; max?: number }): HeaderChipPlan {
  const max = input.max ?? JOURNAL_HEAD_CHIPS_MAX;
  let room = max;
  const shown: LessonMark[] = [];
  const hidden: string[] = [];
  let teacher = false;
  let correction = false;
  let backdated = false;
  const take = (label: string | null, accept: () => void): void => {
    if (!label) return;
    if (room > 0) { room -= 1; accept(); } else hidden.push(label);
  };
  // the weight order is the order of these calls
  const marks = (list: readonly LessonMark[]): void => { for (const mark of list) take(mark.text, () => shown.push(mark)); };
  marks(input.action);
  marks(input.state);
  marks(input.payment);   // the exception of the pay («не входит в зарплату») is money: it outweighs the kind and the teacher (LESSON-TAILS ЭФ4)
  marks(input.kind);
  take(input.teacherLabel, () => { teacher = true; });
  take(input.correctionLabel, () => { correction = true; });
  take(input.backdatedLabel, () => { backdated = true; });
  return { marks: shown, teacher, correction, backdated, hidden };
}

/**
 * Under the items of the menu of a column of the journal (UX pack №26): ONE grey line - what the action does to the money and to the lesson, in the words of the dictionary (§1) and of the
 * windows the items open (the numbers are shown there, by the dry run of the server).
 */
export const COLUMN_ACTION_HINT = {
  reconcile: "Урок войдёт в зарплату того, кто его провёл.",
  cancel_missed: "Урок не войдёт в зарплату; перерасчёт ученикам — по вашему выбору.",
  /** Without the money right the kind of the cancel is not chosen (the window shows what happens to the students' pay): the line does not promise a choice. */
  cancel_missed_no_choice: "Урок не войдёт в зарплату. Что будет с оплатой учеников — покажем в окне",
  correct: "Зарплата и оплата учеников пересчитаются — покажем до сохранения.",
  return: "Урок станет «не проведён» и выйдет из зарплаты.",
  undo_decision: "Урок выйдет из зарплаты — пока месяц не закрыт.",
  /** A cancellation «по вине центра» has a recalculation of the students; a holiday one has none. */
  return_review: "Урок снова ждёт отметки; перерасчёт ученикам снимется.",
  return_review_plain: "Урок снова ждёт отметки.",
  decide_waiting: "Отмена урока ждёт решения: подтвердите, чья вина, — или верните урок на отметку.",
  withdraw: "Отмена снимается: урок снова ждёт отметки.",
} as const;

/** LESSON-TAILS-2 Э2: the grey line of «Вернуть на отметку» by the kind of the cancellation of the column (`cancellationKinds` of the attendance): the recalculation is promised only to «по вине центра»; a holiday and an unknown kind (null) get the plain line. */
export function returnReviewHint(kind: StoredCancellationKind | null | undefined): string {
  return kind === "centre" ? COLUMN_ACTION_HINT.return_review : COLUMN_ACTION_HINT.return_review_plain;
}
