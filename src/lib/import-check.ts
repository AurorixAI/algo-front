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

/**
 * «Для всех N»: the ready map of the server goes in as it is; what stood in those rows is kept for «Отменить».
 * SPEC 44.1: a row whose answer on the screen is not the one the shown plan was counted for (`stale`) is NOT touched: the map was made for the old answers and would put «Это он» and the consent over the person's new answer.
 */
export function applyAction(answers: ImportAnswers, action: ImportSituationAction, stale: ReadonlySet<number> = new Set()): { answers: ImportAnswers; former: FormerAnswers } {
  const next = { ...answers };
  const former: FormerAnswers = {};
  for (const [row, answer] of Object.entries(action.answers)) {
    if (stale.has(Number(row))) continue;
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

/** The same answer (an empty one and none are the same). */
export const sameAnswer = (a: ImportReviewAnswer | undefined, b: ImportReviewAnswer | undefined): boolean =>
  (empty(a) && empty(b)) || ((a?.who ?? null) === (b?.who ?? null) && (a?.second_group ?? null) === (b?.second_group ?? null));

/**
 * SPEC 39.2: the rows whose answer on the screen is NOT the answer the shown plan was counted for (`counted` = the answers the server's last list was counted with).  The words of the server of such a row
 * (`result`, `second`, `summary`, `note`) are about the OLD answer: they are not shown until the count for the new one comes.
 */
export function staleRows(review: ImportReviewRow[] | undefined, answers: ImportAnswers, counted: ImportAnswers): ReadonlySet<number> {
  const out = new Set<number>();
  for (const row of review ?? []) if (!sameAnswer(answers[keyOf(row.row)], counted[keyOf(row.row)])) out.add(row.row);
  return out;
}

/**
 * The rows that still need an answer: the server's `required` of the shown plan, without the rows being checked (their answer is given, the server has not counted it yet).
 * ONE function for «Нужен ответ», «Осталось ответить», the write button, «К следующему» and the fold of the warnings (SPEC 39.2, 39.9).
 */
export const leftRows = (review: ImportReviewRow[] | undefined, stale: ReadonlySet<number>): ImportReviewRow[] => (review ?? []).filter((row) => row.required && !stale.has(row.row));

export interface ImportGroup { key: string; title: string; note: string; count: number; actions: ImportSituationAction[]; rows: ImportReviewRow[] }

/** SPEC 39.4: a mass action is a saving only when its ready map covers this many rows and more. */
export const MASS_MIN_ROWS = 3;

/** What a row would show with this answer of the map: the part the map names, the rest is what the server put (its default or its answer). */
const effective = (row: ImportReviewRow, answer: ImportReviewAnswer | undefined): string => `${answer?.who ?? row.chosen ?? ""}|${answer?.second_group ?? row.second?.chosen ?? ""}`;

/**
 * SPEC 41.3: a ready action stands over its group only when it saves presses AND does something: its map covers MASS_MIN_ROWS rows and more, and applying it changes the answer of at least one row
 * (the map is not already contained in the answers on the screen, with the defaults of the server).  One rule for every action - no case by the key of a situation.
 */
export function massActions(actions: ImportSituationAction[], review: ImportReviewRow[] = [], answers: ImportAnswers = {}): ImportSituationAction[] {
  return actions.filter((action) => {
    const rows = Object.entries(action.answers);
    if (rows.length < MASS_MIN_ROWS) return false;
    return rows.some(([key, wanted]) => {
      const row = review.find((one) => keyOf(one.row) === key);
      return !row || effective(row, wanted) !== effective(row, answers[key]);
    });
  });
}

/** The groups of the list in the order of the server; a row whose situation the server did not name goes to a group of its own title. */
export function groupRows(review: ImportReviewRow[], situations: ImportSituation[] | undefined, answers: ImportAnswers = {}): ImportGroup[] {
  const groups: ImportGroup[] = (situations ?? []).map((one) => ({ key: one.key, title: one.title, note: one.note, count: one.count, actions: massActions(one.actions ?? [], review, answers), rows: [] }));
  for (const row of review) {
    let group = groups.find((one) => one.key === row.situation);
    if (!group) { group = { key: row.situation, title: row.situation_title, note: "", count: 0, actions: [], rows: [] }; groups.push(group); }
    group.rows.push(row);
  }
  for (const group of groups) if (group.count === 0) group.count = group.rows.length;
  return groups.filter((group) => group.rows.length > 0);
}
