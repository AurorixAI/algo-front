/**
 * MONEY-ISSUED Д-2б / S-Y5 (decision of the owner 15.12, `ALGO78_IMPORT_SPEC` 67.4): the three lines of the window «Вернуть деньги» of a student on a pause - what is on the account, how much of it the lessons
 * AFTER the pause still hold, how much can go back.  The NUMBERS are the server's (`account`, `kept`, `kept_lessons`, `kept_from`, `kept_to` of the row); the screen only writes them in words and adds nothing up (143).
 * No `kept` (an older answer, a student outside a pause, nothing kept) - no lines: the window says the one line «Можно вернуть: …» as before.  Pure: no React.
 */
import { formatDayMonthRu } from "./business-time";
import { formatMoney } from "./money-format";
import { pluralRu } from "./plural";

export interface KeptRow {
  account?: number | null;
  kept?: number | null;
  kept_lessons?: number | null;
  kept_from?: string | null;
  kept_to?: string | null;
}

export interface KeptLines {
  /** «На счёте ученика — 444 000 сум» */
  account: string;
  /** «Останется на 3 урока после паузы, 23.11–30.11 — 267 000 сум. Ученик на них ещё придёт.» / without a schedule «Останется на период с 21.11 — 267 000 сум.» */
  kept: string;
  /** «Можно вернуть — 177 000 сум»: the label and the sum are apart (the sum is the limit of the field and stands in bold). */
  refundableLabel: string;
  refundable: number;
  /** At zero: the sentence that follows the sum («Если ученик уйдёт из группы, вернётся вся сумма.»); null otherwise. */
  zeroNote: string | null;
}

export const KEPT_ZERO_NOTE = "Если ученик уйдёт из группы, вернётся вся сумма.";

const whole = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null);

/** The lines, or null when the row does not carry the kept money (the window is then what it was).  `refundableNow`: the limit of the window (`refundable` of the row, or the sum a 409 / a refusal replaced it with) - the ONE number the window reads from the row. */
export function keptLinesOf(row: KeptRow | null | undefined, refundableNow: number): KeptLines | null {
  const kept = whole(row?.kept);
  const account = whole(row?.account);
  const refundable = whole(refundableNow);
  if (kept === null || kept <= 0 || account === null || refundable === null) return null;
  const from = formatDayMonthRu(row?.kept_from);
  const to = formatDayMonthRu(row?.kept_to);
  const lessons = whole(row?.kept_lessons);
  const days = from && to && to !== from ? `${from}\u2060–\u2060${to}` : from || to;
  const keptLine = lessons === null || lessons <= 0
    ? `Останется на период${from ? ` с ${from}` : ""} — ${formatMoney(kept)}.`
    : `Останется на ${lessons} ${pluralRu(lessons, "урок", "урока", "уроков")} после паузы${days ? `, ${days}` : ""} — ${formatMoney(kept)}. Ученик на них ещё придёт.`;
  return { account: `На счёте ученика — ${formatMoney(account)}`, kept: keptLine, refundableLabel: "Можно вернуть —", refundable, zeroNote: refundable <= 0 ? KEPT_ZERO_NOTE : null };
}
