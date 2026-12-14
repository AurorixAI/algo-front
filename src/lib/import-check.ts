/**
 * ALGO-80 step 5 (SPEC 30, 33, 34.5, 34.9): the list «Проверьте совпадения» of the import window.  Pure: no React, no network.
 *  - the answers of the person are kept by row (`{who, second_group}`) and sent as the form field `decisions` = `{plan_token, answers}`;
 *  - the server counts the whole plan again with them: the counters, the list, the groups, the words and the ready maps of the actions «Для всех N» come from its answer - nothing is added up here (LESSONS 143, 259);
 *  - what is done here: put an answer (or a ready map of the server) in, give the former answers back («Отменить»), drop an answer whose row the server counts otherwise now (`row_key`, SPEC 51.1).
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

/** SPEC 51.1: the fingerprint of every row of a list the server counted (`row_key`: the rule, the candidates and their state, the default); a row without one has the empty key. */
export const rowKeysOf = (review: ImportReviewRow[] | undefined): Record<string, string> => {
  const keys: Record<string, string> = {};
  for (const row of review ?? []) keys[keyOf(row.row)] = row.row_key ?? "";
  return keys;
};

/**
 * SPEC 51.1: an answer of the person is an answer to the row AS THE SERVER SHOWED IT.  When the server counts again (a recount, a look at the file after a cut line, a refusal of the write) the answers of the rows whose `row_key`
 * is not the one they were given at are DROPPED (and told to the person); 55.2: an answer of a row that is NOT in the list any more is dropped silently (`gone`): the answer «Новый ученик» is always a valid key, so it would survive a write of a neighbour (or the person's own write whose answer was lost)
 * and add the same student twice.  `answeredAt` = the keys of the list the answers were given on (the last list the screen took).
 */
export function dropChanged(answers: ImportAnswers, answeredAt: Record<string, string>, review: ImportReviewRow[] | undefined): { answers: ImportAnswers; dropped: string[]; gone: string[] } {
  const now = rowKeysOf(review);
  const kept: ImportAnswers = {};
  const dropped: string[] = [];
  const gone: string[] = [];
  for (const [row, answer] of Object.entries(answers)) {
    if (!(row in now)) gone.push(row);                         // 55.2: the row left the list (the person's own answer made it no question): its answer goes, silently
    else if (row in answeredAt && now[row] === answeredAt[row]) kept[row] = answer;
    else dropped.push(row);                                     // the row is in both lists with another key (or the answer was never given on a list): a change of the centre
  }
  return { answers: kept, dropped, gone };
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
export function massActions(actions: ImportSituationAction[], review: ImportReviewRow[] | ReadonlyMap<string, ImportReviewRow> = [], answers: ImportAnswers = {}): ImportSituationAction[] {
  // 51.7: ONE dictionary of the rows by number (a search in the list for every row of every map was O(n^2) on 2000 rows)
  const byRow = review instanceof Map ? review : new Map((review as ImportReviewRow[]).map((one) => [keyOf(one.row), one] as const));
  return actions.filter((action) => {
    const rows = Object.entries(action.answers);
    if (rows.length < MASS_MIN_ROWS) return false;
    return rows.some(([key, wanted]) => {
      const row = byRow.get(key);
      return !row || effective(row, wanted) !== effective(row, answers[key]);
    });
  });
}

/** The groups of the list in the order of the server; a row whose situation the server did not name goes to a group of its own title. */
export function groupRows(review: ImportReviewRow[], situations: ImportSituation[] | undefined, answers: ImportAnswers = {}): ImportGroup[] {
  const byRow = new Map(review.map((row) => [keyOf(row.row), row] as const));
  const groups: ImportGroup[] = (situations ?? []).map((one) => ({ key: one.key, title: one.title, note: one.note, count: one.count, actions: massActions(one.actions ?? [], byRow, answers), rows: [] }));
  const byKey = new Map(groups.map((group) => [group.key, group] as const));
  for (const row of review) {
    let group = byKey.get(row.situation);
    if (!group) { group = { key: row.situation, title: row.situation_title, note: "", count: 0, actions: [], rows: [] }; groups.push(group); byKey.set(row.situation, group); }
    group.rows.push(row);
  }
  for (const group of groups) if (group.count === 0) group.count = group.rows.length;
  return groups.filter((group) => group.rows.length > 0);
}
