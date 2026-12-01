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
  /** `YYYY-MM-DD` of the refund / the transfer. */
  date: string;
  amount: number;
  debt: number;
  name: string;
  /** FRONT-TAILS-2 Г3: the group the money went out of (`groupName`), only when it is NOT the group of the debt (`debtGroupName`) - a transfer between two groups says «из «Г»»; same group or an empty name - null. */
  fromGroup: string | null;
}

export interface IssuedBlock {
  title: string;
  lines: IssuedLine[];
  /** «участие → долг»: what the save confirms. */
  debts: ConfirmDebt[];
  total: number;
  students: number;
  text: string;
}

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** The block as the server sent it (`issued` of a dry run, of a 409), or null when there is none / it is not of this shape (checked field by field, never assumed). */
export function issuedOf(value: unknown): IssuedBlock | null {
  const raw = value as { title?: unknown; lines?: unknown; debts?: unknown; total?: unknown; students?: unknown; text?: unknown } | null | undefined;
  if (!raw || typeof raw !== "object" || !Array.isArray(raw.lines) || !Array.isArray(raw.debts) || !isNumber(raw.total) || raw.total <= 0 || !isText(raw.title)) return null;
  const lines: IssuedLine[] = [];
  for (const item of raw.lines as Array<Record<string, unknown>>) {
    if (!item || !isText(item.membershipId) || !isText(item.name) || !isNumber(item.debt)) return null;
    const sourceMembershipId = isText(item.sourceMembershipId) ? item.sourceMembershipId : item.membershipId;
    lines.push({
      membershipId: item.membershipId, sourceMembershipId, outflowId: isText(item.outflowId) ? item.outflowId : "", studentId: isText(item.studentId) ? item.studentId : "", kind: isText(item.kind) ? item.kind : "", kindText: isText(item.kindText) ? item.kindText : "",
      date: isText(item.date) ? item.date : "", amount: isNumber(item.amount) ? item.amount : 0, debt: item.debt, name: item.name,
      // «из «группа»»: the money went out of ANOTHER stay than the debt is in (the stays are told apart by their ids - two different groups may share a name); the name is only the text
      fromGroup: isText(item.groupName) && sourceMembershipId !== item.membershipId ? item.groupName.trim() : null,
    });
  }
  const debts: IssuedBlock["debts"] = [];
  for (const item of raw.debts as Array<Record<string, unknown>>) {
    if (!item || !isText(item.membershipId) || !isNumber(item.debt)) return null;
    debts.push({ membershipId: item.membershipId, debt: item.debt });
  }
  return { title: raw.title, lines, debts, total: raw.total, students: isNumber(raw.students) ? raw.students : lines.length, text: isText(raw.text) ? raw.text : raw.title };
}

/** The block of the dry run (`issued` of the answer), null when nobody has a debt to confirm. */
export function issuedOfAnswer(answer: unknown): IssuedBlock | null {
  return issuedOf((answer as { issued?: unknown } | null | undefined)?.issued);
}

export const DEBTS_CHANGED_CODE = "RECALC_DEBTS_CHANGED";
export const DEBTS_REQUIRED_CODE = "RECALC_DEBTS_REQUIRED";
export const ISSUED_NEEDS_RIGHT_CODE = "RECALC_ISSUED_NEEDS_MONEY_RIGHT";

/** A 409 that carries the FRESH block (the list of debts changed, or was not confirmed): the window shows the new block and the new button, nothing is closed; null for any other failure. */
export function conflictBlockOf(error: unknown): { block: IssuedBlock; message: string } | null {
  const failure = error as { status?: unknown; code?: unknown; message?: unknown; detail?: unknown } | null | undefined;
  if (!failure || failure.status !== 409 || (failure.code !== DEBTS_CHANGED_CODE && failure.code !== DEBTS_REQUIRED_CODE)) return null;
  const block = issuedOf((failure.detail as { issued?: unknown } | null | undefined)?.issued);
  return block ? { block, message: typeof failure.message === "string" ? failure.message.trim() : "" } : null;
}

/** The refusal of a role without the money right when the return leaves a debt: the sentence of the server, no sums, no «Повторить» (a repeat changes nothing). */
export function isIssuedNeedsRight(error: unknown): boolean {
  return (error as { code?: unknown } | null | undefined)?.code === ISSUED_NEEDS_RIGHT_CODE;
}

/** The body part of the SAVE: the list the person saw, or nothing when there is no debt. */
export function confirmDebtsBody(block: IssuedBlock | null): { confirmDebts?: ConfirmDebt[] } {
  return block ? { confirmDebts: block.debts.map((item) => ({ membershipId: item.membershipId, debt: item.debt })) } : {};
}

/** The button names the outcome: «Сохранить, долг 50 000 сум» (the plain label while there is no debt). */
export function labelWithDebt(plain: string, block: IssuedBlock | null, base = plain): string {
  return block ? `${base}, долг ${formatMoney(block.total)}` : plain;
}

/** The row's debt on the right: «долг 50 000 сум» (the sum is one word: non-breaking spaces, the unit stays with it). */
export function debtCell(debt: number): string {
  return `долг ${formatMoney(debt)}`;
}
