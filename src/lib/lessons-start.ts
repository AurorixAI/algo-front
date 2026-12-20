/**
 * ALGO-95 «Начало занятий»: the types and the reading of the answers of `GET / PUT /auth/org/groups/{id}/lessons-start` (договор ответов 3а, ALGO95_SPEC_R2.md).
 * Every field is read by its name and its type (never «the shape is probably right»); a field that cannot be read is NOT replaced by a guess - the screen draws nothing for it,
 * and a money block that cannot be read closes the button of the window (LESSONS 151, spec 85).  The words (`lineText`, `cardText`, `datesText`, the refusals) are the server's; the screen prints them as they came.
 */
import { formatMoneyInput } from "./money-format";
import { formatDayMonthRu } from "./business-time";

/** The question «Группа занималась до …?» (only when the first paid day of somebody is earlier than the start of the lessons and there is a lesson between). */
export interface LessonsStartQuestion {
  /** The sentence of the yellow line of the card: «По расписанию группа начинает 15.01, а 12 учеников платят раньше. Занималась ли она до 15.01?» (a role without the money right: «… укажет владелец»). */
  cardText: string;
  /** The question of the window; `null` for a role that cannot answer it. */
  askText: string | null;
  /** The earliest day somebody pays from (the date of «Да»); `null` for a role that cannot answer. */
  suggested: string | null;
}

export interface LessonsStart {
  /** The start of the lessons (the `expected` of the next write). */
  date: string;
  /** «Уроки считаются с 11.01.2027» - always there. */
  lineText: string;
  /** «указал Валиев Р., 14.01»; `null` - nobody has said it. */
  setText: string | null;
  confirmed: boolean;
  canEdit: boolean;
  question: LessonsStartQuestion | null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value : null);
const isDay = (value: unknown): value is string => typeof value === "string" && ISO_DAY.test(value);
const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !Array.isArray(value);

/**
 * The answer of the GET.  `null` = draw nothing: no schedule (`date: null`), an old server (404 is handled by the caller), a body that is not what the contract says.
 * A question without its sentence is no question (the card could not say what is asked).
 */
export function parseLessonsStart(raw: unknown): LessonsStart | null {
  if (!isObject(raw) || !isDay(raw.date)) return null;
  const lineText = text(raw.lineText);
  if (!lineText) return null;
  let question: LessonsStartQuestion | null = null;
  if (isObject(raw.question)) {
    const cardText = text(raw.question.cardText);
    if (cardText) {
      question = {
        cardText,
        askText: text(raw.question.askText),
        suggested: isDay(raw.question.suggested) ? raw.question.suggested : null,
      };
    }
  }
  return { date: raw.date, lineText, setText: text(raw.setText), confirmed: raw.confirmed === true, canEdit: raw.canEdit === true, question };
}

/** The owner's window may be opened: the viewer can edit AND there is a question the window can ask (a question with no `askText` / `suggested` is for a role that cannot answer it). */
export function canAnswerQuestion(state: LessonsStart | null): boolean {
  return Boolean(state && state.canEdit && state.question && state.question.askText && state.question.suggested);
}

/** The answer of the person to the question: the `answer` of the body of the PUT (`null` - «Изменить», no question was asked). */
export type LessonsStartChoice = "yes" | "no";


/** The reason of the shut «Сохранить» when the answer is «Да» and the day is not earlier than the start that already is (the server refuses it too: `LESSONS_START_NOT_EARLIER`). */
export const notEarlierWhy = (expected: string): string => `Укажите день раньше ${formatDayMonthRu(expected)} или ответьте «Нет»`;

/**
 * Did the write that was sent reach the server (the line was cut, the answer never came)?  «Нет»: the start stays as it was and the question is gone; the others: the day is the one sent (or the one the server took for it).
 * `read` is what the start looks like now.
 */
export function lessonsStartLanded(read: LessonsStart | null, sent: { days: string[]; expected: string; choice: LessonsStartChoice | null }): boolean {
  if (!read) return false;
  if (sent.choice === "no") return read.date === sent.expected && read.question === null;
  return sent.days.includes(read.date) && read.date !== sent.expected;
}

/** One row of the money block of a probe: a name (a student, «у 11 учеников») and the sum before and after. */
export interface LessonsStartMoneyRow { label: string; was: number; will: number }
/** One month of the money block: «Сумма за январь:», its rows and the sentences under them. */
export interface LessonsStartMoneyBlock { title: string; rows: LessonsStartMoneyRow[]; notes: string[] }

/** The probe / the write: `date` is the day the server took (it may differ from the typed one - earlier than the start of the books, no lesson that day). */
export interface LessonsStartAnswer {
  dryRun: boolean;
  date: string;
  /** «Раньше 01.01 не нужно: с этого дня центр ведёт учёт оплат» - why the date was moved; `null` - it was not. */
  limitText: string | null;
  datesText: string | null;
  /** Empty = nothing to show. */
  money: LessonsStartMoneyBlock[];
  /** The raw `issued` block: read by `useIssuedGate` / `issuedOfAnswer`, not here. */
  issued: unknown;
  savedText: string | null;
}

function readMoneyBlock(raw: unknown): LessonsStartMoneyBlock | null {
  if (!isObject(raw)) return null;
  const rowsRaw = raw.rows === undefined || raw.rows === null ? [] : raw.rows;
  const notesRaw = raw.notes === undefined || raw.notes === null ? [] : raw.notes;
  if (!Array.isArray(rowsRaw) || !Array.isArray(notesRaw)) return null;
  const rows: LessonsStartMoneyRow[] = [];
  for (const item of rowsRaw) {
    if (!isObject(item)) return null;
    const label = text(item.label);
    if (!label || typeof item.was !== "number" || typeof item.will !== "number" || !Number.isFinite(item.was) || !Number.isFinite(item.will)) return null;
    rows.push({ label, was: item.was, will: item.will });
  }
  const notes: string[] = [];
  for (const note of notesRaw) {
    const line = text(note);
    if (line === null) return null;
    notes.push(line);
  }
  return { title: typeof raw.title === "string" ? raw.title : "", rows, notes };
}

/**
 * The money of a probe: ALWAYS a list (the contract); one object is read as a list of one (an older build of the server).  `null` (or no key) = nothing changes and nothing is said.
 * Returns `undefined` when the block cannot be read: the screen does not guess what it says - the button of the window stays shut.
 */
export function parseLessonsStartMoney(raw: unknown): LessonsStartMoneyBlock[] | undefined {
  if (raw === null || raw === undefined) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const blocks: LessonsStartMoneyBlock[] = [];
  for (const item of list) {
    const block = readMoneyBlock(item);
    if (!block) return undefined;
    // a block with nothing in it says nothing
    if (block.rows.length > 0 || block.notes.length > 0) blocks.push(block);
  }
  return blocks;
}

/** The answer of the PUT (probe or write).  `null` when it cannot be read (no day, a money block of an unknown shape): a probe that is not read is a failed probe. */
export function parseLessonsStartAnswer(raw: unknown): LessonsStartAnswer | null {
  if (!isObject(raw) || !isDay(raw.date)) return null;
  const money = parseLessonsStartMoney(raw.money);
  if (money === undefined) return null;
  return {
    dryRun: raw.dryRun === true,
    date: raw.date,
    limitText: text(raw.limitText),
    datesText: text(raw.datesText),
    money,
    issued: raw.issued ?? null,
    savedText: text(raw.savedText),
  };
}

/** «431 000» - the sum of a row without the word «сум» (the title of the block names the month; the mock of the owner shows bare numbers). */
export const lessonsStartSum = (value: number): string => formatMoneyInput(value);

/** The refusal of the server (409 `LESSONS_START_*`, 403, 422): the code, its sentence and the link it offers (a path of ours only). */
export interface LessonsStartRefusal { code: string | null; message: string; link: { text: string; href: string } | null }

/** A link of the server is followed only when it is a path of this site («/owner/payroll?month=2027-01»), never an address elsewhere. */
function safeLink(raw: unknown): { text: string; href: string } | null {
  if (!isObject(raw)) return null;
  const linkText = text(raw.text);
  const href = text(raw.href);
  return linkText && href && /^\/(?!\/)[^\s]*$/.test(href) ? { text: linkText, href } : null;
}

export function lessonsStartRefusalOf(cause: unknown, ours = "Не удалось выполнить действие"): LessonsStartRefusal {
  const source = (cause ?? {}) as { code?: unknown; message?: unknown; detail?: unknown };
  const detail = isObject(source.detail) ? source.detail : null;
  const code = text(detail?.code) ?? text(source.code);
  const message = (text(detail?.message) ?? text(source.message) ?? ours).trim();
  return { code, message, link: safeLink(detail?.link) };
}

/** `LESSONS_START_CHANGED`: somebody changed the start meanwhile; the screen reads it again and says the sentence of the server. */
export const LESSONS_START_CHANGED = "LESSONS_START_CHANGED";

/** Does the answer of the GET mean «this server has no such route» (an old build)?  Then nothing is shown and nothing is called an error. */
export function isMissingRoute(cause: unknown): boolean {
  const status = (cause as { status?: unknown } | null | undefined)?.status;
  return status === 404 || status === 405;
}

/** ALGO-95 п.5.2: the groups whose start of the lessons is not said yet (the summary of «Оплаты», `lessonsStartOpen`): the words are the server's, the groups are links to their schedule. */
export interface LessonsStartOpen { count: number; text: string; groups: Array<{ id: string; name: string }> }

/** `null` (draw nothing): no field, `count` 0 or not a whole number, no sentence of the server; a group without an id or a name is dropped (the sentence stays). */
export function lessonsStartOpenOf(summary: unknown): LessonsStartOpen | null {
  const raw = (summary as { lessonsStartOpen?: unknown } | null | undefined)?.lessonsStartOpen;
  if (!isObject(raw) || typeof raw.count !== "number" || !Number.isInteger(raw.count) || raw.count <= 0) return null;
  const sentence = text(raw.text);
  if (!sentence) return null;
  const groups = Array.isArray(raw.groups) ? raw.groups.flatMap((group) => (isObject(group) && text(group.id) && text(group.name) ? [{ id: String(group.id), name: String(group.name) }] : [])) : [];
  return { count: raw.count, text: sentence, groups };
}
