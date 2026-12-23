/**
 * DAYOFF-2А Э2: the block «Из этого перерасчёта уже выдано — возникнет долг» of the windows that take a recalculation away (a change of the kind of a cancellation «по вине центра» → «праздник»,
 * «Вернуть урок» / «Вернуть на отметку»).  The dry run of the server carries it (`issued`: the title, the rows «ученик · вид · дата · сумма · долг», the debts to confirm, the total); the SAVE must carry the
 * list «участие → долг» the person saw (`confirmDebts`), and when the list is no longer true the server answers 409 `RECALC_DEBTS_CHANGED` / `RECALC_DEBTS_REQUIRED` with the fresh block.
 * The screen says the words and the numbers of the server; it composes no sentence about money of its own (LESSONS 143, 201, 204).  Pure: no React.
 */
import { formatMoney } from "./money-format";

/** One entry of the list the SAVE carries: the membership and the debt the person saw for it. */
export interface ConfirmDebt { membershipId: string; debt: number }

export interface IssuedLine {
  membershipId: string;
  /** The membership the money went out of and the outflow itself (a refund / a transfer): the identity of a row (a student may have two). */
  sourceMembershipId: string;
  outflowId: string;
  studentId: string;
  /** `refund` | `transfer`; the words are `kindText` of the server («возврат», «перевод в «Г2»»). */
  kind: string;
  kindText: string;
  /** LEDGER-FREEZE Э3: the reason of the row in the words of the server («Возврат 21.11 больше, чем положено после изменения»); empty while the server does not send it (the row then says `kindText` and the date). */
  reasonText: string;
  /** `YYYY-MM-DD` of the refund / the transfer. */
  date: string;
  amount: number;
  debt: number;
  name: string;
  /** FRONT-TAILS-2 Г3: the group the money went out of (`groupName`), only when it is NOT the group of the debt (`debtGroupName`) - a transfer between two groups says «из «Г»»; same group or an empty name - null. */
  fromGroup: string | null;
  /** MONEY-ISSUED Д-2б / S-Y1: the row's debt split by the day it falls on (the server's numbers; the screen adds nothing up): `now` today, `later` from `laterFrom` (`YYYY-MM-DD`, null when there is no later part). */
  now: number | null;
  later: number | null;
  laterFrom: string | null;
  /** The sentence of the row when the days of the students differ («Сейчас — 0, с 21.11, когда кончится пауза, — 100 000 сум»); null when one day is common (the title carries it). */
  periodText: string | null;
}

export interface IssuedBlock {
  title: string;
  /** UZ-С5: the bold head of the title («Появится долг 62 000 сум», with «(3 ученика)» for several) - the server gives it apart; the whole title when an answer has no such field */
  titleHead: string;
  /** UZ-С5: why the debt appears («деньги уже возвращены (возврат 19.12). Сейчас — 0, с 22.12, … — 62 000 сум»), as the server wrote it (the screen raises the first letter); null when no part of the debt is held */
  titleCause: string | null;
  lines: IssuedLine[];
  /** «участие → долг»: what the save confirms. */
  debts: ConfirmDebt[];
  total: number;
  students: number;
  text: string;
  /** The same split for the whole block; null for an older answer. */
  now: number | null;
  later: number | null;
  laterFrom: string | null;
}

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const numberOrNull = (value: unknown): number | null => (isNumber(value) ? value : null);
const textOrNull = (value: unknown): string | null => (isText(value) ? value.trim() : null);

/** S-Y1: the words of a block that came in a shape the screen cannot read (no name, no sum): the person is not asked to confirm what he cannot see. */
export const ISSUED_UNREADABLE_TEXT = "Не удалось показать расчёт. Обновите страницу и повторите";

/** The block as the server sent it (`issued` of a dry run, of a 409), or null when there is none / it is not of this shape (checked field by field, never assumed). */
export function issuedOf(value: unknown): IssuedBlock | null {
  const raw = value as { title?: unknown; titleHead?: unknown; titleCause?: unknown; lines?: unknown; debts?: unknown; total?: unknown; students?: unknown; text?: unknown; now?: unknown; later?: unknown; laterFrom?: unknown } | null | undefined;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.lines) || !Array.isArray(raw.debts) || !isNumber(raw.total) || raw.total <= 0 || !isText(raw.title)) return null;
  const lines: IssuedLine[] = [];
  for (const item of raw.lines as Array<Record<string, unknown>>) {
    if (!item || !isText(item.membershipId) || !isText(item.name) || !isNumber(item.debt)) return null;
    const sourceMembershipId = isText(item.sourceMembershipId) ? item.sourceMembershipId : item.membershipId;
    lines.push({
      membershipId: item.membershipId, sourceMembershipId, outflowId: isText(item.outflowId) ? item.outflowId : "", studentId: isText(item.studentId) ? item.studentId : "", kind: isText(item.kind) ? item.kind : "", kindText: isText(item.kindText) ? item.kindText : "", reasonText: isText(item.reasonText) ? item.reasonText : "",
      date: isText(item.date) ? item.date : "", amount: isNumber(item.amount) ? item.amount : 0, debt: item.debt, name: item.name,
      // «из «группа»»: the money went out of ANOTHER stay than the debt is in (the stays are told apart by their ids - two different groups may share a name); the name is only the text
      fromGroup: isText(item.groupName) && sourceMembershipId !== item.membershipId ? item.groupName.trim() : null,
      now: numberOrNull(item.now), later: numberOrNull(item.later), laterFrom: textOrNull(item.laterFrom), periodText: textOrNull(item.periodText),
    });
  }
  const debts: IssuedBlock["debts"] = [];
  for (const item of raw.debts as Array<Record<string, unknown>>) {
    if (!item || !isText(item.membershipId) || !isNumber(item.debt)) return null;
    debts.push({ membershipId: item.membershipId, debt: item.debt });
  }
  return { title: raw.title, titleHead: isText(raw.titleHead) ? raw.titleHead : raw.title, titleCause: textOrNull(raw.titleCause), lines, debts, total: raw.total, students: isNumber(raw.students) ? raw.students : lines.length, text: isText(raw.text) ? raw.text : raw.title, now: numberOrNull(raw.now), later: numberOrNull(raw.later), laterFrom: textOrNull(raw.laterFrom) };
}

/**
 * S-Y1: an `issued` that CAME (not null / undefined) but the screen cannot read (no name, no sum, a broken list) is NOT «no block»: the window must not let the person confirm what he does not see.
 * A well-formed block with nothing to confirm (`total` 0) is not unreadable - it is simply no block.
 */
export function issuedUnreadable(value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (issuedOf(value) !== null) return false;
  const total = (value as { total?: unknown } | null)?.total;
  const shaped = typeof value === "object" && Array.isArray((value as { lines?: unknown }).lines) && Array.isArray((value as { debts?: unknown }).debts) && isText((value as { title?: unknown }).title);
  return !(shaped && isNumber(total) && total <= 0);
}

/** The same for the `issued` of a dry-run answer. */
export function issuedUnreadableOfAnswer(answer: unknown): boolean {
  return issuedUnreadable((answer as { issued?: unknown } | null | undefined)?.issued);
}

/** The block of the dry run (`issued` of the answer), null when nobody has a debt to confirm. */
export function issuedOfAnswer(answer: unknown): IssuedBlock | null {
  return issuedOf((answer as { issued?: unknown } | null | undefined)?.issued);
}

export const DEBTS_CHANGED_CODE = "RECALC_DEBTS_CHANGED";
export const DEBTS_REQUIRED_CODE = "RECALC_DEBTS_REQUIRED";
export const ISSUED_NEEDS_RIGHT_CODE = "RECALC_ISSUED_NEEDS_MONEY_RIGHT";
/** LEDGER-FREEZE Б1: the codes of the ONE check of the money handed out (every action of the list «окна Б1»); the old `RECALC_*` are the cancellation kinds of DAYOFF-2А.  Both families carry the same block. */
export const ISSUED_DEBTS_CHANGED_CODE = "ISSUED_DEBTS_CHANGED";
export const ISSUED_DEBTS_REQUIRED_CODE = "ISSUED_DEBTS_REQUIRED";
export const ISSUED_NEEDS_MONEY_RIGHT_CODE = "ISSUED_NEEDS_MONEY_RIGHT";
/** UZ-С4: the 403 of a role without the money right says its CODE (the bare «Нет доступа к оплатам» of every money route); the screen never reads its words. */
export const MONEY_ACCESS_DENIED_CODE = "MONEY_ACCESS_DENIED";
/** The bare words of that refusal: the server's own words in Russian, and OUR words (the same text) for it in any language - the card «Оплаты вам недоступны» replaces exactly this sentence (`IssuedRefusal`). */
export const MONEY_BARE_TEXT = "Нет доступа к оплатам";
const CONFLICT_CODES: readonly string[] = [DEBTS_CHANGED_CODE, DEBTS_REQUIRED_CODE, ISSUED_DEBTS_CHANGED_CODE, ISSUED_DEBTS_REQUIRED_CODE];

/** A 409 that carries the FRESH block (the list of debts changed, or was not confirmed): the window shows the new block and the new button, nothing is closed; null for any other failure. */
export function conflictBlockOf(error: unknown): { block: IssuedBlock; message: string } | null {
  const failure = error as { status?: unknown; code?: unknown; message?: unknown; detail?: unknown } | null | undefined;
  if (!failure || failure.status !== 409 || typeof failure.code !== "string" || !CONFLICT_CODES.includes(failure.code)) return null;
  const block = issuedOf((failure.detail as { issued?: unknown } | null | undefined)?.issued);
  return block ? { block, message: typeof failure.message === "string" ? failure.message.trim() : "" } : null;
}

/** The refusal of a role without the money right: the debt-check code (`ISSUED_NEEDS_MONEY_RIGHT`, `RECALC_ISSUED_NEEDS_MONEY_RIGHT`) or the 403 «Нет доступа к оплатам» (a plain sentence, NO code: a 403 with a code of its own has its own words) that the money routes answer first: the sentence of the server, no sums, no «Повторить» (a repeat changes nothing). */
export function isIssuedNeedsRight(error: unknown): boolean {
  const failure = error as { code?: unknown; status?: unknown } | null | undefined;
  return failure?.code === ISSUED_NEEDS_RIGHT_CODE || failure?.code === ISSUED_NEEDS_MONEY_RIGHT_CODE || failure?.code === MONEY_ACCESS_DENIED_CODE || (failure?.status === 403 && !failure?.code);
}

/** The sentence the server gave for a refusal of this kind (403 «Нет доступа к оплатам», `ISSUED_NEEDS_MONEY_RIGHT`): the words are the server's, ours only when the answer had none. */
export function refusalWords(error: unknown, ours = MONEY_BARE_TEXT): string {
  const failure = error as { code?: unknown; message?: unknown; detail?: unknown } | null | undefined;
  if (failure?.code === MONEY_ACCESS_DENIED_CODE) return MONEY_BARE_TEXT;          // the bare refusal: by its CODE, in the words of the screen (one meaning in any language)
  const detail = failure?.detail as { message?: unknown } | string | null | undefined;
  const fromDetail = typeof detail === "string" ? detail : typeof detail?.message === "string" ? detail.message : "";
  const text = fromDetail.trim() || (typeof failure?.message === "string" ? failure.message.trim() : "");
  return text || ours;
}

/** The body part of the SAVE: the list the person saw, or nothing when there is no debt. */
export function confirmDebtsBody(block: IssuedBlock | null): { confirmDebts?: ConfirmDebt[] } {
  return block ? { confirmDebts: block.debts.map((item) => ({ membershipId: item.membershipId, debt: item.debt })) } : {};
}

/** The button names the outcome and is the person's agreement: «Сохранить и подтвердить долг» (an action that is already «Подтвердить …» says «Подтвердить пропуск и долг», no double word; the plain label while there is no debt); the sum stands in the block above it, once. */
export function labelWithDebt(plain: string, block: IssuedBlock | null, base = plain, confirms = false): string {
  if (!block) return plain;
  return confirms ? `${base} и долг` : `${base} и подтвердить долг`;
}

/** UZ-С5: the cause under the bold head - the words of the server with the first letter raised (never cut out of the title by a sign: the server gives the two parts apart). */
export function issuedCauseLine(block: Pick<IssuedBlock, "titleCause">): string | null {
  const cause = block.titleCause?.trim();
  return cause ? cause.charAt(0).toUpperCase() + cause.slice(1) : null;
}

/** The row's debt on the right: «долг 50 000 сум» (the sum is one word: non-breaking spaces, the unit stays with it). */
export function debtCell(debt: number): string {
  return `долг ${formatMoney(debt)}`;
}
