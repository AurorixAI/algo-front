/**
 * ALGO-80 step 4 (SPEC 19.1, 20): the questions of the import window.  Pure: no React, no network.
 *  - the answers of the person are kept as the person gave them (`LocalAnswer`) and turned into the form field `decisions` (`plan_token`, `answers`, `overrides`);
 *  - the server counts the whole plan again with them: the counters, the skipped, the warnings, the questions and every text come from its answer - nothing is added up here (LESSONS 143);
 *  - what is kept here is only WHICH of the texts of the server stands for the answer given (the key of `summary` / `result_lines` / `note_lines`).
 */
import type { ImportPresumed, ImportQuestion, ImportQuestionSecondStep } from "./ops-b-types";

/** What the person chose in one question.  `picks`: `file_pair` of three rows or more - the choice of every row from the second (the key of its option). */
export interface LocalAnswer {
  choice?: string;
  second_step?: string;
  selected_rows?: number[];
  picks?: Record<number, string>;
}
export type LocalAnswers = Record<string, LocalAnswer>;
/** «Другой ученик» of a row «counted as the same»: row -> `other`. */
export type RowOverrides = Record<number, "other">;

/** The wire form of an answer (`ImportAnswerIn`). */
export interface WireAnswer { choice?: string; second_step?: string; selected_rows?: number[]; partition?: number[][] }
export interface WireDecisions { plan_token: string; answers: Record<string, WireAnswer>; overrides: Record<string, "other"> }

export const QUESTIONS_PENDING = "QUESTIONS_PENDING";
export const QUESTIONS_CHANGED = "QUESTIONS_CHANGED";

/** A question that is a choice of rows of a file (`file_pair` of three rows or more). */
export const hasRowChoices = (question: ImportQuestion): boolean => (question.row_choices?.length ?? 0) > 0;
/** `second_group_bulk` with «Выбрать по одному»: the rows are switched on one by one. */
export const isBulk = (question: ImportQuestion): boolean => question.kind === "second_group_bulk" || question.kind === "identity_bulk";
export const BY_ONE = "by_one";

/** The second step the first answer leads to (the student is in other groups), or null. */
export function secondStepOf(question: ImportQuestion, answer: LocalAnswer | undefined): ImportQuestionSecondStep | null {
  if (!answer?.choice) return null;
  return (question.second_steps ?? []).find((step) => step.after.includes(answer.choice as string)) ?? null;
}

/** `file_pair`: how the rows fall into students.  Two rows: the `partition` of the chosen option; three and more: the row-by-row choices (the first row is student 1, a row joins the group of `joins_row` or opens a new student). null while not all rows are chosen. */
export function partitionOf(question: ImportQuestion, answer: LocalAnswer | undefined): number[][] | null {
  if (question.kind !== "file_pair") return null;
  if (hasRowChoices(question)) {
    const choices = question.row_choices ?? [];
    const picks = answer?.picks ?? {};
    if (choices.some((rowChoice) => !picks[rowChoice.row])) return null;
    const first = question.rows[0];
    const groups: number[][] = [[first]];
    for (const rowChoice of choices) {
      const option = rowChoice.options.find((candidate) => candidate.key === picks[rowChoice.row]);
      if (!option) return null;
      const join = option.joins_row;
      const target = join == null ? null : groups.find((group) => group.includes(join));
      if (target) target.push(rowChoice.row);
      else groups.push([rowChoice.row]);
    }
    return groups;
  }
  const option = question.options.find((candidate) => candidate.key === answer?.choice);
  return option?.partition ?? null;
}

/** The key of the texts of the server for the answer given (`summary`, `result_lines`, `note_lines`); null while the answer is not complete (a second step still to take, a row still to choose). */
export function answerKey(question: ImportQuestion, answer: LocalAnswer | undefined): string | null {
  if (!answer) return null;
  if (hasRowChoices(question)) return partitionOf(question, answer) ? "partition" : null;
  if (!answer.choice) return null;
  if (secondStepOf(question, answer)) return answer.second_step ? `${answer.choice}:${answer.second_step}` : null;
  return answer.choice;
}

/** The answer as the server takes it; null when there is nothing to send yet. */
export function wireAnswer(question: ImportQuestion, answer: LocalAnswer | undefined): WireAnswer | null {
  if (!answer) return null;
  if (question.kind === "file_pair") {
    const partition = partitionOf(question, answer);
    return partition ? { partition } : null;
  }
  if (!answer.choice) return null;
  const out: WireAnswer = { choice: answer.choice };
  if (answer.second_step) out.second_step = answer.second_step;
  if (answer.choice === BY_ONE && question.kind === "second_group_bulk") out.selected_rows = [...(answer.selected_rows ?? [])].sort((a, b) => a - b);
  return out;
}

/** The form field `decisions`; undefined when there is nothing to say (the first preview). */
export function buildDecisions(planToken: string | undefined, questions: ImportQuestion[], answers: LocalAnswers, overrides: RowOverrides): string | undefined {
  const wire: Record<string, WireAnswer> = {};
  for (const question of questions) {
    const one = wireAnswer(question, answers[question.id]);
    if (one) wire[question.id] = one;
  }
  const rows: Record<string, "other"> = {};
  for (const [row, value] of Object.entries(overrides)) rows[row] = value;
  if (!planToken && Object.keys(wire).length === 0 && Object.keys(rows).length === 0) return undefined;
  const decisions: WireDecisions = { plan_token: planToken ?? "", answers: wire, overrides: rows };
  return JSON.stringify(decisions);
}

/** The questions the server still waits an answer for (`answered` is its word, the screen does not guess it). */
export const unansweredQuestions = (questions: ImportQuestion[] | undefined): ImportQuestion[] => (questions ?? []).filter((question) => !question.answered);

/** After a new state of the server: an answer to a question that is gone (the data changed) is dropped, the others stay. */
export function pruneAnswers(questions: ImportQuestion[], answers: LocalAnswers): LocalAnswers {
  const ids = new Set(questions.map((question) => question.id));
  const out: LocalAnswers = {};
  for (const [id, answer] of Object.entries(answers)) if (ids.has(id)) out[id] = answer;
  return out;
}

export function pruneOverrides(presumed: ImportPresumed[] | undefined, overrides: RowOverrides): RowOverrides {
  const rows = new Set((presumed ?? []).map((one) => one.row));
  const out: RowOverrides = {};
  for (const [row, value] of Object.entries(overrides)) if (rows.has(Number(row))) out[Number(row)] = value;
  return out;
}

/** The refusal of the write that keeps the person on the step «Проверка»: the code of the issue, the server's own words. */
export function questionsRefusal(issues: Array<{ code?: string | null; message: string; level?: string }> | undefined): { code: string; message: string } | null {
  const found = (issues ?? []).find((issue) => issue.code === QUESTIONS_PENDING || issue.code === QUESTIONS_CHANGED);
  return found ? { code: found.code as string, message: found.message } : null;
}

/** The issues of the file itself: the questions' refusals are not a defect of the file. */
export const fileIssues = <T extends { code?: string | null }>(issues: T[]): T[] => issues.filter((issue) => issue.code !== QUESTIONS_PENDING && issue.code !== QUESTIONS_CHANGED);

/** After this answer the card stays open for the person to read what stands under it: a note of the server for the answer, the switches of «по одному», the choices per row. */
export function holdsCard(question: ImportQuestion, answer: LocalAnswer): boolean {
  if (hasRowChoices(question)) return true;
  if (question.kind === "second_group_bulk" && answer.choice === BY_ONE) return true;
  const key = answerKey(question, answer);
  return Boolean(key && question.note_lines?.[key]);
}
