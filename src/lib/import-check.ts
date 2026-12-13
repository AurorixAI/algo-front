/**
 * ALGO-80 step 5 (SPEC 30, 33, 34.5, 34.9): the list «Проверьте совпадения» of the import window.  Pure: no React, no network.
 *  - the answers of the person are kept by row (`{who, second_group}`) and sent as the form field `decisions` = `{plan_token, answers}`;
 *  - the server counts the whole plan again with them: the counters, the list, the groups, the words and the ready maps of the actions «Для всех N» come from its answer - nothing is added up here (LESSONS 143, 259);
 *  - what is done here: put an answer (or a ready map of the server) in, give the former answers back («Отменить»), drop an answer the server does not accept.
 */
import type { ImportReviewAnswer, ImportReviewRow, ImportSituation, ImportSituationAction } from "./ops-b-types";

/** The answers of the person by row (the key is the number of the row as text, as in the form field). */
export type ImportAnswers = Record<string, ImportReviewAnswer>;
/** What stood in the rows before an action of a group: `undefined` = the row had no answer of its own. */
export type FormerAnswers = Record<string, ImportReviewAnswer | undefined>;

export const QUESTIONS_PENDING = "QUESTIONS_PENDING";
export const QUESTIONS_CHANGED = "QUESTIONS_CHANGED";
export const QUESTIONS_INVALID = "QUESTIONS_INVALID";
const REFUSALS = [QUESTIONS_PENDING, QUESTIONS_CHANGED, QUESTIONS_INVALID];

/** The server's situation of the rows that stand already in the group of the row (the answer by default): they are folded in ONE line (SPEC 33.4). */
export const SITUATION_ALREADY_HERE = "already_here";

const keyOf = (row: number): string => String(row);
const empty = (answer: ImportReviewAnswer | undefined): boolean => !answer || (answer.who == null && answer.second_group == null);

/** The form field `decisions`; undefined when there is nothing to say (the first preview of a file). */
export function buildDecisions(planToken: string | undefined, answers: ImportAnswers): string | undefined {
  const wire: ImportAnswers = {};
  for (const [row, answer] of Object.entries(answers)) if (!empty(answer)) wire[row] = { who: answer.who ?? null, second_group: answer.second_group ?? null };
  if (!planToken && Object.keys(wire).length === 0) return undefined;
  return JSON.stringify({ plan_token: planToken ?? "", answers: wire });
}

/** The refusal of the write that keeps the person on the list: the code of the issue and the server's own words. */
export function questionsRefusal(issues: Array<{ code?: string | null; message: string }> | undefined): { code: string; message: string } | null {
  const found = (issues ?? []).find((issue) => issue.code != null && REFUSALS.includes(issue.code));
  return found ? { code: found.code as string, message: found.message } : null;
}

/** The issues of the file itself: the refusals of the answers are not a defect of the file. */
export const fileIssues = <T extends { code?: string | null }>(issues: T[]): T[] => issues.filter((issue) => !(issue.code != null && REFUSALS.includes(issue.code)));

/** One answer of the person to a row: the part given replaces the old one, the other part stays; an answer left empty is no answer. */
export function putAnswer(answers: ImportAnswers, row: number, part: Partial<ImportReviewAnswer>): ImportAnswers {
  const now = { who: answers[keyOf(row)]?.who ?? null, second_group: answers[keyOf(row)]?.second_group ?? null, ...part };
  const next = { ...answers };
  if (empty(now)) delete next[keyOf(row)]; else next[keyOf(row)] = now;
  return next;
}

/** «Для всех N»: the ready map of the server goes in as it is; what stood in those rows is kept for «Отменить». */
export function applyAction(answers: ImportAnswers, action: ImportSituationAction): { answers: ImportAnswers; former: FormerAnswers } {
  const next = { ...answers };
  const former: FormerAnswers = {};
  for (const [row, answer] of Object.entries(action.answers)) {
    former[row] = answers[row];
    if (empty(answer)) delete next[row]; else next[row] = { who: answer.who ?? null, second_group: answer.second_group ?? null };
  }
  return { answers: next, former };
}

/** «Отменить»: the former answers of those rows come back. */
export function undoAction(answers: ImportAnswers, former: FormerAnswers): ImportAnswers {
  const next = { ...answers };
  for (const [row, answer] of Object.entries(former)) if (answer) next[row] = answer; else delete next[row];
  return next;
}

/** After a refusal that brought a NEW list (the data changed, an answer did not fit): the answers of the rows whose options are still the same stay, the others go. */
export function pruneByOptions(review: ImportReviewRow[], answers: ImportAnswers): ImportAnswers {
  const next: ImportAnswers = {};
  for (const row of review) {
    const mine = answers[keyOf(row.row)];
    if (!mine) continue;
    const kept: ImportReviewAnswer = {
      who: mine.who != null && row.options.some((option) => option.key === mine.who) ? mine.who : null,
      second_group: mine.second_group != null && (row.second?.options ?? []).some((option) => option.key === mine.second_group) ? mine.second_group : null,
    };
    if (!empty(kept)) next[keyOf(row.row)] = kept;
  }
  return next;
}

/** What the row shows as chosen: the answer just given, else what the server put (its answer or its default). */
export const shownWho = (row: ImportReviewRow, answer: ImportReviewAnswer | undefined): string | null => answer?.who ?? row.chosen;
export const shownSecond = (row: ImportReviewRow, answer: ImportReviewAnswer | undefined): string | null => answer?.second_group ?? row.second?.chosen ?? null;

/** The rows that still need an answer of their own (the server's `required`). */
export const requiredRows = (review: ImportReviewRow[] | undefined): ImportReviewRow[] => (review ?? []).filter((row) => row.required);

/** «К следующему»: the first row of the list still waiting for an answer. */
export const firstRequired = (review: ImportReviewRow[] | undefined): ImportReviewRow | undefined => (review ?? []).find((row) => row.required);

export interface ImportGroup { key: string; title: string; note: string; count: number; actions: ImportSituationAction[]; rows: ImportReviewRow[] }

/** The groups of the list in the order of the server; a row whose situation the server did not name goes to a group of its own title. */
export function groupRows(review: ImportReviewRow[], situations: ImportSituation[] | undefined): ImportGroup[] {
  const groups: ImportGroup[] = (situations ?? []).map((one) => ({ key: one.key, title: one.title, note: one.note, count: one.count, actions: one.actions ?? [], rows: [] }));
  for (const row of review) {
    let group = groups.find((one) => one.key === row.situation);
    if (!group) { group = { key: row.situation, title: row.situation_title, note: "", count: 0, actions: [], rows: [] }; groups.push(group); }
    group.rows.push(row);
  }
  for (const group of groups) if (group.count === 0) group.count = group.rows.length;
  return groups.filter((group) => group.rows.length > 0);
}
