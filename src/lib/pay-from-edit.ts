/**
 * ALGO-101 «Исправить „Оплату с“»: the line `payFrom` of the row of a membership (the card of a student → «Оплаты») and the calls of its window (ALGO100_101_SPEC.md, раздел 2).
 * Every field is read by its name and its type; a line that cannot be read is NOT replaced by a guess - nothing is drawn.  The words (`sourceText`, `setText`, the refusals, `savedText`) are the server's.
 */
import type { MembershipPaymentRow } from "./payments";

export interface PayFromLine {
  /** The day the student pays from (the `expected` of the next write). */
  date: string;
  /** The role may change it (the right to money, the stay is open, the date is not set by a transfer). */
  canEdit: boolean;
  /** «перевод из «Математика 6Б»»: who set the day when it is not a person's choice (then `canEdit` is false); `null` - nobody. */
  sourceText: string | null;
  /** «исправил Валиев Р., 20.01»; `null` - nobody corrected it. */
  setText: string | null;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() !== "" ? value : null);

/** The line of a row.  `null` (draw nothing): the server sent no `payFrom` (a role without the right, an old server) or one that is not what the contract says. */
export function payFromOf(row: Pick<MembershipPaymentRow, "payFrom"> | null | undefined): PayFromLine | null {
  const raw = row?.payFrom as Record<string, unknown> | null | undefined;
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || typeof raw.date !== "string" || !ISO_DAY.test(raw.date)) return null;
  return { date: raw.date, canEdit: raw.canEdit === true, sourceText: text(raw.sourceText), setText: text(raw.setText) };
}

/** Did the write that was sent reach the server?  The day that stands now is one of the days sent (or the one the server took for it) and it is not the day that stood before. */
export function payFromLanded(read: PayFromLine | null, sent: { days: string[]; expected: string }): boolean {
  return Boolean(read) && sent.days.includes((read as PayFromLine).date) && (read as PayFromLine).date !== sent.expected;
}

/** The refusal codes of the window: the day changed meanwhile and the prefix of all the others (`PAY_FROM_TRANSFER`, `_MARKED`, `_SHEET`, `_RANGE`, `_LEFT`). */
export const PAY_FROM_CHANGED = "PAY_FROM_CHANGED";
export const PAY_FROM_CODE_PREFIX = "PAY_FROM_";

export const PAY_FROM_WINDOW_TITLE = "Исправить «Оплату с»";
export const PAY_FROM_FIELD_LABEL = "Оплата с";
export const PAY_FROM_NOOP_TEXT = "«Оплата с» не изменилась";
