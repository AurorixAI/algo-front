/**
 * LOGIC-A «деньги», payroll part: payouts of the teachers' pay (decision 6), the divisor by month (F7), the lines of a sheet split
 * by lesson type (F14), the money cover of a lesson (decision 5) and the demand for the fingerprint (F14).
 * Contract: `tests/fixtures/logicA` (A19–A28).  The sentences of a payout state (`PayoutState.text`) are the server's (spec §5.8).
 *
 * The pay of a teacher is a different account from the student's: «начислено / к выплате» keep their words here (owner 21.10).
 * Pure: no React, no network.
 */
import { formatBusinessDate, formatIsoDateLabel, formatUtcNaiveAsBusinessDateTime, utcNaiveToBusinessIsoDate } from "./business-time";
import { CLOSE_MONTH_LABEL } from "./closed-period";
import { MONTHS_GENITIVE } from "./ru-calendar";
import { formatMoneyInput, formatSignedMoney } from "./money-format";
import {
  formatDateRu,
  formatMoney,
  isIsoDate,
  MAX_MONEY,
  NOTE_MAX,
  parseMoneyInput,
  pluralRu,
  REASON_MAX,
  REASON_MIN,
  subtractYears,
} from "./payments";
import {
  lessonTypeLabel,
  monthNameRu,
  monthTitle,
  RATE_FROM_START,
  RATE_FROM_START_LABEL,
  type PayrollErrorLike,
  type PayrollLine,
  type PayrollMark,
} from "./payroll";
import { CHIP_TONE_CLASS, type ChipTone } from "./chip-tone";
import type { SheetFact, SheetFactKind } from "./payroll";

const num = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
};
const arr = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

// ── Payouts ─────────────────────────────────────────────────────────────────

export type PayoutMethod = "cash" | "card" | "bank_transfer" | "other";
export type PayoutStateKind = "unpaid" | "due" | "settled" | "overpaid";

export const PAYOUT_METHODS: Array<{ key: PayoutMethod; label: string }> = [
  { key: "cash", label: "Наличные" },
  { key: "card", label: "Карта" },
  { key: "bank_transfer", label: "Перевод" },
  { key: "other", label: "Другое" },
];

export function payoutMethodLabel(method: string | null | undefined): string {
  return PAYOUT_METHODS.find((item) => item.key === method)?.label ?? "Способ не указан";
}

export interface PayoutOut {
  id: string;
  sheet_id: string;
  teacher_id: string;
  /** `YYYY-MM` of the sheet: a payout belongs to the month of the sheet, not to the day it was paid. */
  month: string;
  amount: number;
  paid_on: string;
  method: PayoutMethod;
  note: string | null;
  sheet_revision: number;
  sheet_total: number;
  created_by_name: string | null;
  created_at: string | null;
  voided_at: string | null;
  void_reason: string | null;
}

export interface PayoutState {
  saved_total: number;
  /** The pay by today's data; null when it cannot be counted (no rate, a hand-set price): the saved sum stands. */
  fresh_total: number | null;
  target: number;
  paid: number;
  /** target − paid: positive «доплатить», negative «переплачено». */
  balance: number;
  state: PayoutStateKind;
  /** Money-1 A1b: always `saved` - the payout is by the SAVED total of the sheet (the field stays for older answers: `fresh` = the target was the fresh total). */
  basis: "fresh" | "saved";
  /** Money-1 A1b: fresh total − saved total (0: the sheet is up to date or cannot be counted); the payout does not move, the sheet says «изменилась на ±N» and waits for «Пересохранить». */
  changed_by: number;
  /** The sentence of the server for `changed_by` («После сохранения ведомость изменилась на +125 000. Пересохраните ведомость, чтобы учесть»); null without a change. */
  change_text: string | null;
  /** The sentence of the server (spec §5.8). */
  text: string;
  /** Live and cancelled, the oldest first. */
  items: PayoutOut[];
  /** R3 3: the advance of the earlier months of this teacher, how much of it this month's total took (`target` is AFTER it) and what this month hands on to the next one. */
  carry_in: number;
  carry_used: number;
  advance_out: number;
}

export interface PayoutCreated {
  payout: PayoutOut;
  state: PayoutState;
}

export interface PayoutVoided {
  payout: PayoutOut;
  state: PayoutState;
}

export interface PayoutCreate {
  amount: number;
  paid_on?: string | null;
  method?: PayoutMethod | null;
  note?: string | null;
  /** MN-32: the server answers 409 `OVERPAY_CONFIRM_REQUIRED` to a payout above the balance until this is `true` AND `overpay` is the sum the owner was shown (R3 7). */
  confirm_overpay?: boolean;
  overpay?: number;
}

export function normalizePayout(raw: Partial<PayoutOut> | null | undefined): PayoutOut | null {
  if (!raw || !raw.id) return null;
  return {
    id: String(raw.id),
    sheet_id: String(raw.sheet_id ?? ""),
    teacher_id: String(raw.teacher_id ?? ""),
    month: String(raw.month ?? ""),
    amount: num(raw.amount),
    paid_on: String(raw.paid_on ?? ""),
    method: (raw.method as PayoutMethod) ?? "other",
    note: raw.note ?? null,
    sheet_revision: num(raw.sheet_revision),
    sheet_total: num(raw.sheet_total),
    created_by_name: raw.created_by_name ?? null,
    created_at: raw.created_at ?? null,
    voided_at: raw.voided_at ?? null,
    void_reason: raw.void_reason ?? null,
  };
}

/** A state read without surprises: numbers are numbers, the list is a list, an older answer without it is «не выплачено». */
export function normalizePayoutState(raw: Partial<PayoutState> | null | undefined): PayoutState | null {
  if (!raw) return null;
  const items = arr<Partial<PayoutOut>>(raw.items).map(normalizePayout).filter((item): item is PayoutOut => item !== null);
  const kind = raw.state === "due" || raw.state === "settled" || raw.state === "overpaid" ? raw.state : "unpaid";
  return {
    saved_total: num(raw.saved_total),
    fresh_total: raw.fresh_total === null || raw.fresh_total === undefined ? null : num(raw.fresh_total),
    target: num(raw.target),
    paid: num(raw.paid),
    balance: num(raw.balance),
    state: kind,
    basis: raw.basis === "fresh" ? "fresh" : "saved",
    changed_by: num(raw.changed_by),
    change_text: typeof raw.change_text === "string" && raw.change_text.trim() ? raw.change_text.trim() : null,
    text: String(raw.text ?? ""),
    items,
    carry_in: num(raw.carry_in),
    carry_used: num(raw.carry_used),
    advance_out: num(raw.advance_out),
  };
}

/** The payouts that count (not cancelled). */
export function livePayouts(state: Pick<PayoutState, "items"> | null | undefined): PayoutOut[] {
  return arr<PayoutOut>(state?.items).filter((item) => !item.voided_at);
}

export type PayoutTone = "none" | "due" | "ok" | "over";

export interface PayoutChip {
  text: string;
  tone: PayoutTone;
}

/**
 * The chip of the «Выплата» column: «Не выплачено» / «Выплачено 475 000 из 600 000» / «Выплачено полностью» / «Переплачено 125 000».  The payout is by the SAVED total of
 * the sheet (Money-1 A1b): a change of the data after the saving is the line `payoutChangeText`, never a different target.  null while the teacher has no saved sheet.
 */
export function payoutChip(state: PayoutState | null | undefined): PayoutChip | null {
  if (!state) return null;
  switch (state.state) {
    case "settled":
      return { text: "Выплачено полностью", tone: "ok" };
    case "overpaid":
      return { text: overpaidText(state), tone: "over" };
    case "due":
      return { text: `Выплачено ${formatMoney(state.paid)} из ${formatMoney(state.target)}`, tone: "due" };
    default:
      return { text: "Не выплачено", tone: "none" };
  }
}

/**
 * Paid more than accrued (UX pack §1): in an OPEN month (`basis` fresh) it is «Выплачено вперёд 74 166 сум» - the accrual of the rest of the month covers it; in a CLOSED month it is «Выплачено больше на
 * 16 666 сум» - it will be taken off the next payout.  Never «Переплачено».
 */
export function overpaidText(state: Pick<PayoutState, "basis" | "balance">): string {
  return state.basis === "fresh" ? `Выплачено вперёд ${formatMoney(-state.balance)}` : `Выплачено больше на ${formatMoney(-state.balance)}`;
}

/**
 * G3M Ф9: has the month ENDED - by the date of its last day, not by «the month is open» (a REOPENED past month is open for corrections, but nothing is accrued in it any more: an overpay
 * is not covered «до конца месяца», it is taken off the next payout).  `month` is `YYYY-MM`; unknown month - not ended.
 */
export function monthHasEnded(month: string | null | undefined, today: string = formatBusinessDate()): boolean {
  const match = /^(\d{4})-(\d{2})$/.exec(month ?? "");
  if (!match) return false;
  const last = new Date(Date.UTC(Number(match[1]), Number(match[2]), 0)).toISOString().slice(0, 10);
  return last < today;
}

/** What an overpay means, said once under the figures of the sheet: open month - it is covered by the accruals to the end of the month; closed month - it is taken off the next payout. */
export function overpaidExplain(state: Pick<PayoutState, "basis">, ended = false): string {
  return state.basis === "fresh" && !ended
    ? "Покроется начислениями до конца месяца; если останется — уменьшит следующую выплату."
    : "Вычтем из следующей выплаты.";
}

export const PAYOUT_CHIP_TONE: Record<PayoutTone, ChipTone> = { none: "neutral", due: "warn", ok: "ok", over: "info" };
export const PAYOUT_CHIP_CLASS: Record<PayoutTone, string> = {
  none: CHIP_TONE_CLASS[PAYOUT_CHIP_TONE.none],
  due: CHIP_TONE_CLASS[PAYOUT_CHIP_TONE.due],
  ok: CHIP_TONE_CLASS[PAYOUT_CHIP_TONE.ok],
  over: CHIP_TONE_CLASS[PAYOUT_CHIP_TONE.over],
};

/**
 * The chip of the BLOCK «Выплата» on a sheet (walk of 05.11, D-3, rule 87): the card above already says the sum («К выплате» / «Начислено сейчас») and the list below lists
 * the payouts, so the chip names the ONE thing neither says - what is left («Осталось выплатить 116 667») or what was overpaid.  The chip of a month row (`payoutChip`) is
 * self-contained, because the row has no such card.  An open month never says «Выплачено полностью»: it is paid by what is accrued NOW («На сегодня выплачено всё»).
 */
export function sheetPayoutChip(state: PayoutState | null | undefined): PayoutChip | null {
  if (!state) return null;
  switch (state.state) {
    case "settled":
      if (state.paid === 0 && state.carry_used > 0) return { text: "Закрыто авансом", tone: "ok" };
      return { text: state.basis === "fresh" ? "На сегодня выплачено всё" : "Выплачено полностью", tone: "ok" };
    case "overpaid":
      return { text: overpaidText(state), tone: "over" };
    case "due":
      return { text: `Осталось выплатить ${formatMoney(state.balance)}`, tone: "due" };
    default:
      // the card's sum is the whole sheet; with the advance of the earlier months taken off the payable sum is another number, and only the chip says it
      return state.carry_used > 0 && state.balance > 0 ? { text: `Осталось выплатить ${formatMoney(state.balance)}`, tone: "due" } : { text: "Не выплачено", tone: "none" };
  }
}

/**
 * The server's sentence under the figures, only when it says what the chip and the figures do not (rel-b3 walk: «Переплачено 25 000» stood
 * three times): a month the advance of the earlier months closed whole.
 */
export function payoutNote(state: PayoutState | null | undefined): string | null {
  if (!state || !state.text) return null;
  // R3 #20: a month that is still open is paid by what is accrued NOW - the sentence of the server says it: «Месяц открыт: начислено сейчас N, выплачено M, к выплате N−M»;
  // paid MORE than accrued is worded here (§1): «Выплачено вперёд …» is the chip, the sentence says what it means
  if (state.basis === "fresh") return state.state === "overpaid" ? `Месяц открыт: начислено сейчас ${formatMoney(state.target)}, выплачено ${formatMoney(state.paid)}. ${overpaidExplain(state)}` : state.text;
  return state.state === "settled" && state.paid === 0 && state.carry_used > 0 ? state.text : null;
}

export interface SheetHeadline {
  /** The caption over the big number. */
  label: string;
  value: number;
  /** «Сохранено 03.11: 45 000 сум»: the saved sum, small, only where the big number is not it; null otherwise. */
  saved: string | null;
}

/**
 * The big number on top of a sheet (walk of 05.11, D-2).  A CLOSED month is paid by the saved total: «К выплате».  An OPEN month is paid by what is accrued NOW (rule 20 of the server:
 * `payout.basis` is `fresh`), so the saved total is only a stage of it: the big number is «Начислено сейчас» (`payout.fresh_total`) and the saved one is a small line - never a «К выплате».
 * While the owner has unsaved edits the total is the table's («Итог с правками»), as it always was.  Nothing is told by dates here: the state of the month is the server's field.
 */
export function sheetHeadline(input: { total: number; dirty: boolean; payout: Partial<PayoutState> | null | undefined; updatedAt: string | null | undefined }): SheetHeadline {
  const state = normalizePayoutState(input.payout);
  if (!state || state.basis !== "fresh" || state.fresh_total === null) return { label: "К выплате", value: input.total, saved: null };
  if (input.dirty) return { label: "Итог с правками", value: input.total, saved: null };
  if (state.changed_by === 0) return { label: "Начислено на сегодня", value: state.fresh_total, saved: null };
  const day = formatUtcNaiveAsBusinessDateTime(input.updatedAt).split(" ")[0] ?? "";
  const on = /^\d{2}\.\d{2}\./.test(day) ? ` ${day.slice(0, 5)}` : "";
  return { label: "Начислено на сегодня", value: state.fresh_total, saved: `Сохранено${on}: ${formatMoney(state.saved_total)}` };
}

/**
 * The caption in the HEAD of the table of a sheet whose data moved after the saving (UX pack №3 / №19; re-walk of 05.11, R2-2а): the card says the number of NOW, the table and the Excel file are the lines of
 * the SAVED sheet - «Показана сохранённая версия — 120 834 сум», so one sheet never reads as two totals.  The button that renews the table is in the block «Что нужно сделать», not here.  null when the
 * fresh total is the saved one (or cannot be counted): nothing to say.
 */
export function savedTableNote(input: { payout: Partial<PayoutState> | null | undefined; updatedAt?: string | null }): string | null {
  const state = normalizePayoutState(input.payout);
  if (!state || state.fresh_total === null || state.changed_by === 0) return null;
  // release review 06.11: the heading of the table names the version and its total - «Сохранённая версия 05.11 · 120 834 сум»
  const day = savedDayShort(input.updatedAt);
  return `Сохранённая версия${day ? ` ${day}` : ""} · ${formatMoney(state.saved_total)}`;
}

/** «05.11» - the day a sheet was saved, from its UTC time of saving; "" when unknown. */
function savedDayShort(updatedAt: string | null | undefined): string {
  const day = formatUtcNaiveAsBusinessDateTime(updatedAt).split(" ")[0] ?? "";
  return /^\d{2}\.\d{2}\./.test(day) ? day.slice(0, 5) : "";
}

/**
 * The ONE short line beside the big number of a sheet whose data moved after the saving (release review 06.11, rule 113: a sum is explained on the same screen):
 * «В таблице ниже — сохранённая версия 05.11: 120 834 сум (на 45 000 сум больше)» - «больше» / «меньше» is the saved version against what is accrued now.  The call to save is said ONCE, by «Что нужно сделать».
 */
export function sheetVersionLine(input: { payout: Partial<PayoutState> | null | undefined; updatedAt?: string | null }): string | null {
  const state = normalizePayoutState(input.payout);
  if (!state || state.fresh_total === null || state.changed_by === 0) return null;
  const day = savedDayShort(input.updatedAt);
  const diff = state.saved_total - state.fresh_total;
  const against = diff === 0 ? "" : ` (на ${formatMoney(Math.abs(diff))} ${diff > 0 ? "больше" : "меньше"})`;
  return `В таблице ниже — сохранённая версия${day ? ` ${day}` : ""}: ${formatMoney(state.saved_total)}${against}`;
}

/**
 * The TOTALS of the printed sheet of a changed month (UX pack №3 / №19): the print is a document - ONE total, the saved one («Итог ведомости 120 834 сум», the lines of the table add up to it) and ONE line
 * about the accrual of today («Начислено на 05.11: 75 834 сум (месяц идёт)»).  null when nothing moved: the card prints as it is.  `today` is `YYYY-MM-DD`.
 */
export function sheetPrintTotals(input: { payout: Partial<PayoutState> | null | undefined; today: string }): { label: string; value: number; accruedLine: string } | null {
  const state = normalizePayoutState(input.payout);
  if (!state || state.fresh_total === null || state.changed_by === 0) return null;
  const day = /^\d{4}-(\d{2})-(\d{2})/.exec(input.today);
  const on = day ? ` на ${day[2]}.${day[1]}` : "";
  return { label: "Итог ведомости", value: state.saved_total, accruedLine: `Начислено${on}: ${formatMoney(state.fresh_total)}${state.basis === "fresh" ? " (месяц идёт)" : " (данные изменились после сохранения)"}` };
}

/** The facts that describe the SAVED sheet (not the rate in force): what was counted, what is without pay, what waits for a decision. */
const SAVED_KINDS: ReadonlySet<SheetFactKind> = new Set<SheetFactKind>(["counted", "unpaid", "undecided"]);
/** A part that comes as a ready Russian string (no kind): the kind is read off its first words.  The screen always passes the kinds (`sheetFacts`); this is for the Russian strings of a caller that has only text. */
const SAVED_FACT_RU = /^(засчитано|без оплаты|не решено)/;
function savedFactOf(fact: SheetFact | string): { text: string; saved: boolean } {
  if (typeof fact !== "string") return { text: fact.text, saved: SAVED_KINDS.has(fact.kind) };
  return { text: fact, saved: SAVED_FACT_RU.test(fact) };
}

/**
 * The line of facts of an OPEN month's card (walk of 05.11, 4б): the big number is what is accrued now, and the counts under it belong to the SAVED sheet - so they stand in its brackets:
 * «Сохранено 03.11: 45 000 сум — засчитано 3 посещения · Ставка: Группа 50%».  The rate is the one in force, it stays outside.
 */
export function splitSavedFacts(facts: ReadonlyArray<SheetFact | string>): { counted: string[]; rest: string[] } {
  const parts = facts.map(savedFactOf);
  return { counted: parts.filter((part) => part.saved).map((part) => part.text), rest: parts.filter((part) => !part.saved).map((part) => part.text) };
}

/**
 * The ONE line of a changed sheet (UX pack №3): «Сохранено 5 ноября: 120 834 сум (−45 000)» - what is saved and by how much the salary moved; the button that saves the new sum is in the block «Что нужно сделать».
 * null when the payout state does not say it.
 */
export function savedChangeLine(input: { payout: Partial<PayoutState> | null | undefined; updatedAt: string | null | undefined }): string | null {
  const state = normalizePayoutState(input.payout);
  if (!state || state.fresh_total === null || state.changed_by === 0) return null;
  const iso = utcNaiveToBusinessIsoDate(input.updatedAt);
  const day = iso ? formatDateRu(iso) : "";
  // re-audit С1: the change (−45 000) is said ONCE - by the block «Что нужно сделать»; the card says what was saved
  return `Сохранено${day ? ` ${day}` : ""}: ${formatMoney(state.saved_total)}`;
}

export function savedFactsLine(saved: string, facts: ReadonlyArray<SheetFact | string>): string {
  const { counted, rest } = splitSavedFacts(facts);
  // R2-2в: a dash, not a bracket - a count may carry a bracket of its own («не решено 3 посещения (в сумму не входят)»), and a bracket inside a bracket reads badly
  return [counted.length > 0 ? `${saved} — ${counted.join(", ")}` : saved, ...rest].join(" · ");
}

/**
 * What kind of payout a line of the history is (walk of 05.11, 4а): the line says the KIND («аванс» - the payout goes beyond what the month asks for), never the state of the month - the state is
 * the chip's word («Выплачено полностью», «Переплачено …»).  A payout is walked in the order it was made: the part that lies above `target` is the advance.  null: an ordinary payout.
 */
export function payoutKindMark(state: Pick<PayoutState, "items" | "target">, item: Pick<PayoutOut, "id">): string | null {
  let before = 0;
  for (const payout of state.items) {
    if (payout.voided_at) continue;
    if (payout.id === item.id) {
      if (before >= state.target) return "аванс";
      return before + payout.amount > state.target ? "с авансом" : null;
    }
    before += payout.amount;
  }
  return null;
}

/** Money-1 A1b: the one button of a sheet whose data moved after the saving (it was «Пересчитать»): the new version holds the fresh numbers. */
export const RESAVE_LABEL = "Сохранить новую сумму";

/**
 * Money-1 A1b: the data of a saved sheet moved after the saving (a late payment, a mark corrected): «изменилось на +125 000».  The payout does not move with it - the sheet
 * waits for «Пересохранить».  0 / absent: nothing to say.
 */
export function payoutChangedBy(state: Pick<PayoutState, "changed_by"> | null | undefined): number {
  return state?.changed_by ?? 0;
}

/** The short line of the month list under the payout chip: «изменилось на +125 000» (the long sentence of the server is its tooltip). */
export function payoutChangeLine(state: Pick<PayoutState, "changed_by" | "change_text"> | null | undefined): { text: string; title: string | null } | null {
  const delta = payoutChangedBy(state);
  if (delta === 0) return null;
  return { text: `Зарплата изменилась на ${formatSignedMoney(delta)}`, title: state?.change_text ?? null };
}

// ── The form «Отметить выплату» ─────────────────────────────────────────────

export interface PayoutFormValues {
  /** Digits with separators, as typed. */
  amount: string;
  paidOn: string;
  method: PayoutMethod | null;
  note: string;
}

export const PAYOUT_ACTION_LABEL = "Записать выплату";
/** UX pack №9: the window only RECORDS a payout - the centre pays the teacher itself. */
export const PAYOUT_SUBTITLE = "Запись о выплате — деньги ALGO не переводит.";
export const PAYOUT_MAX_AGE_YEARS = 3;

/** The amount the form starts with: what is left to pay (never negative); empty when nothing is left. */
export function defaultPayoutAmount(state: PayoutState | null | undefined): number | null {
  const left = Math.max(0, state?.balance ?? 0);
  return left > 0 ? left : null;
}

export function emptyPayoutValues(today: string, state: PayoutState | null | undefined): PayoutFormValues {
  const amount = defaultPayoutAmount(state);
  return { amount: amount === null ? "" : formatMoneyInput(amount), paidOn: today, method: null, note: "" };
}

export function validatePayout(values: PayoutFormValues, today: string): string | null {
  const amount = parseMoneyInput(values.amount);
  if (amount === null) return "Укажите сумму";
  if (amount < 1) return "Сумма должна быть больше нуля";
  if (amount > MAX_MONEY) return "Сумма слишком большая";
  if (!isIsoDate(values.paidOn)) return "Укажите дату выплаты";
  if (values.paidOn > today) return "Дата выплаты не может быть в будущем";
  if (values.paidOn < subtractYears(today, PAYOUT_MAX_AGE_YEARS)) return "Дата выплаты старше 3 лет";
  if (!values.method) return "Выберите способ выплаты";
  if (values.note.trim().length > NOTE_MAX) return `Примечание не длиннее ${NOTE_MAX} символов`;
  return null;
}

/** `confirmedOverpay`: the sum of the server's question the owner answered «Записать как аванс» to (MN-32, R3 7); never sent by default. */
export function buildPayoutBody(values: PayoutFormValues, confirmedOverpay: number | null = null): PayoutCreate {
  const body: PayoutCreate = { amount: parseMoneyInput(values.amount) ?? 0, paid_on: values.paidOn, method: values.method ?? "other" };
  const note = values.note.trim();
  if (note) body.note = note;
  if (confirmedOverpay !== null) { body.confirm_overpay = true; body.overpay = confirmedOverpay; }
  return body;
}

/** MN-32: the question of the window when the SERVER says the payout is above the balance (it counts the balance under the lock of the sheet, the screen may be stale). */
export function payoutOverpayQuestion(overpay: number, basis: PayoutState["basis"] = "saved", ended = false): string {
  // UX pack №9: ONE plaque, the whole sentence (the words of the server: «Выплачено вперёд …» / «Выплачено больше … — вычтем из следующей выплаты»).
  // An open month is paid by what is accrued now (R3 #20): the payout above it is made ahead of what the month has not earned yet.
  return basis === "fresh" && !ended
    ? `Это на ${formatMoney(overpay)} больше начисленного сейчас: эти ${formatMoney(overpay)} запишем как выплату вперёд — она покроется начислениями до конца месяца; если останется — уменьшит следующую выплату.`
    : `Это на ${formatMoney(overpay)} больше, чем осталось выплатить: эти ${formatMoney(overpay)} запишем как выплату вперёд и вычтем из следующей выплаты.`;
}

/** An OPEN month is paid by what is accrued now and hands nothing on yet (`advance_out = 0`): only what is left of the overpay at the END of the month goes on. */
export const PAYOUT_ADVANCE_HINT_OPEN = "Покроется начислениями до конца месяца; если останется — уменьшит следующую выплату.";

/**
 * Under the chip of a sheet: only what the chip and the card do not say, and no number twice (walk of 05.11, D-3, rule 87).
 * The advance of the earlier months is named with its sum (nothing else on the screen says it); the overpay of a CLOSED month is already in the chip, so the line says only what
 * happens to it («Вычтем из следующей выплаты»), and the sum is repeated only when it is not the chip's (the advance then includes what is left of earlier ones).
 * An OPEN month hands nothing on yet: the overpay may still be earned back.  Empty when there is nothing to add.
 */
export function advanceLines(state: PayoutState | null | undefined, month?: string | null): string[] {
  if (!state) return [];
  const lines: string[] = [];
  if (state.carry_used > 0) {
    const whole = state.state === "settled" && state.paid === 0;
    lines.push(`Выплачено больше в прошлом месяце: ${formatMoney(state.carry_used)} — вычтено${whole ? " целиком" : ", «К выплате» уменьшена на эту сумму"}`);   // словарь §1 (как в Excel сервера)
  }
  if (state.basis === "fresh") {
    // an ENDED month (a reopened one too) accrues nothing more: the overpay goes off the next payout (G3M Ф9)
    if (state.state === "overpaid") lines.push(monthHasEnded(month) ? "Вычтем из следующей выплаты" : PAYOUT_ADVANCE_HINT_OPEN);
  } else if (state.advance_out > 0) {
    lines.push(state.state === "overpaid" && state.advance_out === -state.balance
      ? "Вычтем из следующей выплаты"
      : `Аванс ${formatMoney(state.advance_out)} вычтем из следующей выплаты`);
  }
  return lines;
}

/**
 * Under the amount (UX pack №9): what this payout does to the month - «Останется выплатить 125 000 сум» / «Это вся сумма — выплата за октябрь будет закрыта» / «Это на 50 000 сум больше остатка».
 * `month` is `YYYY-MM` (the month of the sheet).  An earlier overpay is not «left to pay» (as the server's question, rel-b3 walk).
 */
export function payoutAfterText(amount: number | null, state: PayoutState | null | undefined, month?: string | null): string {
  if (amount === null || amount < 1 || !state) return "";
  const rest = Math.max(state.balance, 0) - amount;
  if (rest > 0) return `Останется выплатить ${formatMoney(rest)}`;
  // re-audit С6: «закрыта» is a word of the month («Месяц закрыт»): here it is the rest that is 0
  if (rest === 0) return "Это вся сумма — останется выплатить 0 сум";
  return `Это на ${formatMoney(-rest)} ${state.basis === "fresh" ? "больше начисленного сейчас" : "больше, чем осталось выплатить"}`;
}

/**
 * The ONE line over the form of the payout (UX pack №9): «К выплате 757 500 сум»; the second figure only when a part is paid already («Осталось выплатить 607 500 сум из 757 500 сум»).  An open month
 * says «К выплате сейчас» (what is accrued now).  Nothing left to pay: no line - the note under says what it means.
 */
export function payoutHeadline(state: PayoutState | null | undefined): string | null {
  if (!state) return null;
  const left = Math.max(state.balance, 0);
  if (left === 0) return null;
  if (state.paid > 0) return `Осталось выплатить ${formatMoney(left)} из ${formatMoney(state.target)}`;
  return `${state.basis === "fresh" ? "К выплате сейчас" : "К выплате"} ${formatMoney(left)}`;
}

/** One payout of the history: «05.11.2026 · 475 000 · Наличные · Арслан». */
export function payoutLine(payout: Pick<PayoutOut, "paid_on" | "amount" | "method" | "created_by_name">): string {
  return [formatDateRu(payout.paid_on), formatMoney(payout.amount), payoutMethodLabel(payout.method), payout.created_by_name].filter(Boolean).join(" · ");
}

export function validatePayoutVoid(reason: string | null | undefined): string | null {
  const text = (reason ?? "").trim();
  if (text.length < REASON_MIN) return `Укажите причину (не короче ${REASON_MIN} символов)`;
  if (text.length > REASON_MAX) return `Причина не длиннее ${REASON_MAX} символов`;
  return null;
}

export type PayoutErrorKind = "overpay_confirm" | "duplicate" | "already_voided" | "amount_range" | "paid_on_range" | "method_required" | "reason_required" | "other";

const PAYOUT_ERROR: Record<string, PayoutErrorKind> = {
  OVERPAY_CONFIRM_REQUIRED: "overpay_confirm",
  DUPLICATE_PAYOUT: "duplicate",
  ALREADY_VOIDED: "already_voided",
  AMOUNT_RANGE: "amount_range",
  PAID_ON_RANGE: "paid_on_range",
  METHOD_REQUIRED: "method_required",
  REASON_REQUIRED: "reason_required",
};

export function payoutError(error: PayrollErrorLike | null | undefined): { kind: PayoutErrorKind; message: string; overpay: number | null } {
  const code = error?.code ?? (error?.detail as { code?: string } | null | undefined)?.code;
  const message = (error?.message || "Не удалось выполнить действие").replace(/[.\s]+$/, "");
  const kind = (code && PAYOUT_ERROR[code]) || "other";
  const extra = (error?.detail as { overpay?: unknown } | null | undefined)?.overpay;
  return { kind, message, overpay: kind === "overpay_confirm" && typeof extra === "number" && extra > 0 ? extra : null };
}

// ── The cover of a lesson (decision 5) ──────────────────────────────────────

/** «из них списано центром: 2 урока» — lessons whose student was released by the centre but are paid to the teacher. */
export function writtenOffText(lessons: number): string | null {
  if (!lessons || lessons < 1) return null;
  return `из них списано центром: ${lessons} ${pluralRu(lessons, "урок", "урока", "уроков")}`;
}

/** Lessons of a line whose cover is a forgiven debt (`cover = "writeoff"`); the server's `written_off` count when it sends one. */
export function writtenOffLessons(line: Pick<PayrollLine, "marks"> & { written_off?: number }): number {
  if (typeof line.written_off === "number") return line.written_off;
  return arr<PayrollMark & { cover?: string | null }>(line.marks).filter((mark) => mark.cover === "writeoff").length;
}

export function sheetWrittenOffLessons(sheet: { written_off_total?: number; lines: Array<Pick<PayrollLine, "marks"> & { written_off?: number }> }): number {
  if (typeof sheet.written_off_total === "number") return sheet.written_off_total;
  return sheet.lines.reduce((total, line) => total + writtenOffLessons(line), 0);
}

// ── F14: the lines of a student split by lesson type ───────────────────────

export interface SplitLine {
  /** The first row of the student's lines in this block carries the name; the others are sub-rows of the same student. */
  first: boolean;
  /** «Группа · 6 уроков» when the student has lines of several types in the group; else null. */
  typeLabel: string | null;
}

/** «Группа · 6 уроков» / «Пара · 6 уроков». */
export function typeLineLabel(type: unknown, counted: number): string {
  return `${lessonTypeLabel(type)} · ${counted} ${pluralRu(counted, "урок", "урока", "уроков")}`;
}

/** A line key of a split line is `<membership>:<type>`; an ordinary line's is the membership id. */
export function isSplitLine(line: { line_key?: string | null }): boolean {
  return Boolean(line.line_key && line.line_key.includes(":"));
}

/**
 * For the lines of one block in the order they are shown: which row starts a student and which carry the «Группа · 6 уроков»
 * sub-labels.  A student with one line has none.
 */
export function splitLayout(lines: ReadonlyArray<{ membership_id: string; lesson_type: string; counted: number; line_key?: string | null }>): SplitLine[] {
  const perMembership = new Map<string, number>();
  for (const line of lines) perMembership.set(line.membership_id, (perMembership.get(line.membership_id) ?? 0) + 1);
  const seen = new Set<string>();
  return lines.map((line) => {
    const first = !seen.has(line.membership_id);
    seen.add(line.membership_id);
    return { first, typeLabel: (perMembership.get(line.membership_id) ?? 0) > 1 || isSplitLine(line) ? typeLineLabel(line.lesson_type, line.counted) : null };
  });
}

// ── F7: the divisor by month ────────────────────────────────────────────────

export interface DivisorRow {
  /** `YYYY-MM` (`2020-01` is «с самого начала»). */
  valid_from: string;
  divisor: number;
}

export interface PayrollSettingsFull {
  divisor: number;
  valid_from?: string | null;
  updated_by?: string | null;
  updated_at?: string | null;
  history?: DivisorRow[];
  /** Money-1 A3: only the answer of a change - the saved sheets from `valid_from` that now differ from what was saved (`lib/money-effects.ts`). */
  money_effects?: unknown;
}

export const DIVISOR_HELP = "Старые месяцы не меняются. Месяцы, рассчитанные с другим делителем, покажут «Данные изменились».";
export const DIVISOR_FROM_LABEL = "Делитель действует с месяца";

/** «С октября 2026 — 13 · раньше 12» (newest first); the first row is «С самого начала — 12». */
export function divisorHistoryRows(history: DivisorRow[] | null | undefined): Array<{ key: string; from: string; divisor: number; text: string }> {
  const rows = arr<DivisorRow>(history).map((row) => ({ valid_from: String(row.valid_from), divisor: num(row.divisor) })).sort((a, b) => (a.valid_from < b.valid_from ? -1 : 1));
  return rows
    .map((row, index) => {
      const earlier = index > 0 ? rows[index - 1] : null;
      const from = row.valid_from === RATE_FROM_START ? RATE_FROM_START_LABEL : `С ${monthWordGenitive(row.valid_from)}`;
      const fromStart = row.valid_from === RATE_FROM_START;
      const month = fromStart ? "" : monthWordGenitive(row.valid_from);
      const text = fromStart
        ? (earlier ? `${RATE_FROM_START_LABEL} — ${row.divisor} · раньше ${earlier.divisor}` : `${RATE_FROM_START_LABEL} — ${row.divisor}`)
        : (earlier ? `С ${month} — ${row.divisor} · раньше ${earlier.divisor}` : `С ${month} — ${row.divisor}`);
      return { key: row.valid_from, from, divisor: row.divisor, text };
    })
    .reverse();
}

// «с октября 2026»: the month after «с» takes the genitive.

/** «октября 2026» after «с»: the title of the month in the genitive («С октября 2026»). */
export function monthWordGenitive(month: string): string {
  const index = Number(month.slice(5, 7)) - 1;
  return `${MONTHS_GENITIVE[index] ?? month} ${month.slice(0, 4)}`;
}

/** The divisor in force in a month by the history (12 without one): what the settings say next to «Сейчас». */
export function divisorFor(history: DivisorRow[] | null | undefined, month: string, fallback = 12): number {
  const rows = arr<DivisorRow>(history).filter((row) => row.valid_from <= month).sort((a, b) => (a.valid_from < b.valid_from ? -1 : 1));
  return rows.length > 0 ? num(rows[rows.length - 1].divisor) : fallback;
}

/** `PUT /org/payroll/settings`: the divisor and the month it starts in. */
export function buildDivisorBody(divisor: number, validFrom: string): { divisor: number; valid_from: string } {
  return { divisor, valid_from: validFrom };
}

/** The line under the form that says what saving does: «С октября 2026 делитель 13 (сейчас 12). Старые месяцы не меняются.» */
export function divisorChangeText(divisor: number | null, validFrom: string, current: number): string {
  if (divisor === null) return "";
  if (validFrom === RATE_FROM_START) return `С самого начала делитель ${divisor} (сейчас ${current}). Старые месяцы не меняются.`;
  const month = monthWordGenitive(validFrom);
  return divisor === current ? `С ${month} делитель ${divisor}, как сейчас.` : `С ${month} делитель ${divisor} (сейчас ${current}). Старые месяцы не меняются.`;
}

export function divisorMonthTitle(month: string): string {
  return month === RATE_FROM_START ? RATE_FROM_START_LABEL : monthTitle(month);
}

// ── F14: the fingerprint is required to save a calculation ─────────────────

export const FINGERPRINT_REQUIRED_TEXT = "Откройте расчёт заново: сохранение без проверки данных невозможно";

/** 422 `LINE_NOT_FOUND`: a ticked line is not on the sheet any more (the data moved): the page reads the sheet again. */
export const LINE_NOT_FOUND_TEXT = "Строка ведомости изменилась — обновите страницу";

export function isLineNotFound(error: PayrollErrorLike | null | undefined): boolean {
  return error?.code === "LINE_NOT_FOUND";
}

export function isFingerprintRequired(error: PayrollErrorLike | null | undefined): boolean {
  return error?.code === "FINGERPRINT_REQUIRED";
}

/** The first problem of a payroll error of the LOGIC-A routes, in words (the fingerprint has its own, the rest are the server's). */
export function payrollLogicaErrorText(error: PayrollErrorLike | null | undefined): string | null {
  if (isFingerprintRequired(error)) return FINGERPRINT_REQUIRED_TEXT;
  if (error?.code === "DIVISOR_RANGE") return error.message || "Делитель: от 1 до 31";
  return null;
}
