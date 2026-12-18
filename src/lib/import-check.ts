/**
 * ALGO-80 step 5 (SPEC 30, 33, 34.5, 34.9): the list «Проверьте совпадения» of the import window.  Pure: no React, no network.
 *  - the answers of the person are kept by row (`{who, second_group, key}`) and sent as the form field `decisions` = `{plan_token, answers}`;
 *  - SPEC 62.1 / 62.5: `key` = the `row_key` the row had on the list the answer was given on; it is kept WITH the answer (also in the memory of «Отменить») and only SENT: the screen does not compare keys - the server names the rows whose answer
 *    is of another version (`dropped_rows` of a preview, `changed_rows` of the refusal of a write) and the screen takes off exactly those (`removeRows`);
 *  - the server counts the whole plan again with them: the counters, the list, the groups, the words and the ready maps of the actions «Для всех N» come from its answer - nothing is added up here (LESSONS 143, 259);
 *  - what is done here: put an answer (or a ready map of the server) in, give the former answers back («Отменить»), take off the answers of the rows the server names.
 */
import { NBSP, groupDigits } from "./money-format";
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
  for (const [row, answer] of Object.entries(answers)) if (!empty(answer)) wire[row] = { who: answer.who ?? null, second_group: answer.second_group ?? null, key: answer.key };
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

/**
 * One answer of the person to a row: the part given replaces the old one, the other part stays; an answer left empty is no answer.
 * 62.5: the key of an answer is the key the row has on the list the answer is given on (`rowKey`); a part added to an answer that is there already (`keepKey`: the second group after «Это он») keeps the key of that answer -
 * the person has not answered the first part on the new version of the row.
 */
export function putAnswer(answers: ImportAnswers, row: number, part: Partial<Omit<ImportReviewAnswer, "key">>, rowKey: string, keepKey = false): ImportAnswers {
  const before = answers[keyOf(row)];
  const now = { who: before?.who ?? null, second_group: before?.second_group ?? null, ...part, key: keepKey && before ? before.key : rowKey };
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
    if (empty(answer)) delete next[row]; else next[row] = { who: answer.who ?? null, second_group: answer.second_group ?? null, key: answer.key };      // 62.3: the key is the server's own, as it came
  }
  return { answers: next, former };
}

/** «Отменить»: the former answers of those rows come back WITH the keys they had (62.5: no check here - if a row changed meanwhile the server names it at the next count and the answer goes then). */
export function undoAction(answers: ImportAnswers, former: FormerAnswers): ImportAnswers {
  const next = { ...answers };
  for (const [row, answer] of Object.entries(former)) if (answer) next[row] = answer; else delete next[row];
  return next;
}

/**
 * SPEC 62.5: the rows the SERVER named (`dropped_rows` of a count, `changed_rows` of the refusal of a write) lose their answer - exactly those, no other rule here.  `removed` = the rows that had an answer on the screen.
 */
export function removeRows(answers: ImportAnswers, named: readonly number[] | undefined): { answers: ImportAnswers; removed: string[] } {
  const kept: ImportAnswers = { ...answers };
  const removed: string[] = [];
  for (const row of named ?? []) if (keyOf(row) in kept) { delete kept[keyOf(row)]; removed.push(keyOf(row)); }
  return { answers: kept, removed };
}

/**
 * SPEC 63.6: the answers the person can SEE on the shown plan (the rows he can still change or that wait for him): the row stands in the plan and asks, is answered by him, has its second group chosen, or its answer is not counted yet.
 * The answer of a row that stopped being a question (its question went away by another answer) stays in the memory just to go to the server: closing the window loses nothing the person sees.
 */
export const seenAnswers = (review: ImportReviewRow[] | undefined, answers: ImportAnswers, counted: ImportAnswers): string[] =>
  Object.keys(answers).filter((key) => {
    const row = (review ?? []).find((one) => String(one.row) === key);
    return row !== undefined && (row.required || row.chosen_by === "answer" || row.second?.chosen != null || !sameAnswer(answers[key], counted[key]));
  });

/** «ответы в строках 3, 5 сняты — проверьте их» (62.5 а): the rows are numbers of the file, in order. */
export function removedWords(rows: readonly number[]): string {
  const sorted = [...rows].sort((a, b) => a - b);
  return sorted.length === 1 ? `Ответ в строке ${sorted[0]} снят — проверьте его.` : `Ответы в строках ${sorted.join(", ")} сняты — проверьте их.`;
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

/** SPEC 62.6: «до 1 000 строк на лист» - the number is the server's (`max_rows`), grouped by thousands by the common `groupDigits`; the words never break apart (a phone does not leave «лист» alone on a line). */
export const rowsLimitWords = (maxRows: number): string => `до${NBSP}${groupDigits(String(maxRows))}${NBSP}строк${NBSP}на${NBSP}лист`;

/**
 * 55.8 (S-W 61 №11: lives with the rules of the window, not in the module of the CSV report): the refusal of the write that says «nothing was written».  The server's fuse of overload (`src/core/overload.py`, `ConcurrencyFuse._refuse`) answers 503 `{"detail": BUSY_TEXT, "code": "server_busy"}` BEFORE the route runs.
 * The pool of connections answers a WRITE with the same code but another sentence («Действие могло сохраниться…»): that one is NOT «nothing written» and goes the way of a cut line.
 * S-Y 56.5: the two are told apart by the FIELD `nothing_written: true` of the body of the fuse (read into `nothingWritten` of the error), not by its sentence: the code AND the field.
 */
export const FUSE_BUSY_CODE = "server_busy";
export const isNothingWrittenRefusal = (error: unknown): boolean => {
  const e = error as { status?: unknown; code?: unknown; nothingWritten?: unknown } | null | undefined;
  return e?.status === 503 && e.code === FUSE_BUSY_CODE && e.nothingWritten === true;
};
