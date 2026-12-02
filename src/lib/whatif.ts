/**
 * «Деньги-1 / Б», Б3: the window «Что изменится» of a change of a price - for EVERY student the change moves:
 * «было → станет» in сум, in lessons and in dates (decision of the owner 06.11: the paid-but-not-begun is recalculated by the new price, so the window shows who and by how much BEFORE
 * the confirmation).  Pure: no React, no network.  The numbers and the summary sentence are the server's (`impact.money`); this file only arranges them as rows of a table.  The window of the billing MODE is `regime-preview.ts` (REGIME-PREVIEW).
 * Contract: `MONEY1_B_SERVER_REPORT.md` («Контракт для фронта» Б3, «Раунд R3»).
 */
import { daysBetween, formatDateRu, formatDayMonthRu, formatRecordWhen } from "./business-time";
import { formatMoney, formatSignedMoney, tidyMoneyText } from "./money-format";
import { daysLabel, lessonsWord, pluralRu } from "./plural";

const int = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : 0;
};
const str = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const list = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);

export interface LessonsPack {
  covered: number;
  used: number;
  left: number;
  package_size: number;
}

/** The first period of the student that begins AFTER the change reaches him and costs another sum (a student who pays in time has no difference in his account that day, but the next period costs another). */
export interface NextPeriod {
  period_from: string;
  period_to: string;
  amount_before: number;
  amount_after: number;
  difference: number;
  /** A student on packages: «следующий пакет», the day is a forecast by the schedule (≈). */
  package: boolean;
}

/** One student of a window of a price. */
export interface WhatIfItem {
  membership_id: string;
  student_name: string;
  debt_before: number;
  debt_after: number;
  advance_before: number;
  advance_after: number;
  paid_until_before: string | null;
  paid_until_after: string | null;
  has_money: boolean;
  lessons_before: LessonsPack | null;
  lessons_after: LessonsPack | null;
  next_period: NextPeriod | null;
  /** The server's own sentence about the student (the screen reader and the fallback). */
  text: string;
}

/** A student with an individual price: the number stays, the meaning of it may change. */
export interface OverrideStudent {
  membership_id: string;
  student_name: string;
  price: number;
  reason: string | null;
  group_price_before: number | null;
  group_price_after: number | null;
  difference_after: number | null;
  text: string | null;
}

export type WhatIfKind = "price";

export interface WhatIfWindow {
  kind: WhatIfKind;
  /** The sentence over the list («Изменится у 3 учеников: долг вырастет на …»), the server's. */
  text: string;
  items: WhatIfItem[];
  itemsTotal: number;
  truncated: boolean;
  overrides: OverrideStudent[];
  overrideTotal: number;
  overrideTruncated: boolean;
  /** The day the accounts are read on (price: the day the price reaches the student). */
  asOf: string | null;
  nextPeriodStudents: number;
  nextPeriodDeltaTotal: number;
  lessonsLostTotal: number;
}

const lessonsPack = (raw: unknown): LessonsPack | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<LessonsPack>;
  return { covered: int(r.covered), used: int(r.used), left: int(r.left), package_size: int(r.package_size) };
};

const nextPeriod = (raw: unknown): NextPeriod | null => {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Partial<NextPeriod>;
  const from = str(r.period_from);
  if (!from) return null;
  return { period_from: from, period_to: str(r.period_to) ?? from, amount_before: int(r.amount_before), amount_after: int(r.amount_after), difference: int(r.difference), package: Boolean(r.package) };
};

export function normalizeWhatIfItem(raw: Partial<WhatIfItem> | null | undefined): WhatIfItem {
  const r = (raw ?? {}) as Partial<WhatIfItem>;
  return {
    membership_id: String(r.membership_id ?? ""),
    student_name: String(r.student_name ?? ""),
    debt_before: int(r.debt_before),
    debt_after: int(r.debt_after),
    advance_before: int(r.advance_before),
    advance_after: int(r.advance_after),
    paid_until_before: str(r.paid_until_before),
    paid_until_after: str(r.paid_until_after),
    has_money: Boolean(r.has_money),
    lessons_before: lessonsPack(r.lessons_before),
    lessons_after: lessonsPack(r.lessons_after),
    next_period: nextPeriod(r.next_period),
    text: String(r.text ?? ""),
  };
}

function normalizeOverride(raw: Partial<OverrideStudent> | null | undefined): OverrideStudent {
  const r = (raw ?? {}) as Partial<OverrideStudent>;
  const maybe = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null);
  return {
    membership_id: String(r.membership_id ?? ""),
    student_name: String(r.student_name ?? ""),
    price: int(r.price),
    reason: str(r.reason),
    group_price_before: maybe(r.group_price_before),
    group_price_after: maybe(r.group_price_after),
    difference_after: maybe(r.difference_after),
    text: str(r.text),
  };
}

/**
 * The window of a change of the price (`impact.money` of `PUT …/price` and `…/price-override`) in one shape.
 * `null` when the server sent nothing (an older server, a role without money).
 */
export function normalizeWhatIf(raw: Record<string, unknown> | null | undefined, kind: WhatIfKind = "price"): WhatIfWindow | null {
  if (!raw || typeof raw !== "object") return null;
  const items = list<Partial<WhatIfItem>>(raw.items).map(normalizeWhatIfItem);
  const overrides = list<Partial<OverrideStudent>>(raw.override_students).map(normalizeOverride);
  return {
    kind,
    text: tidyMoneyText(String(raw.text ?? "")),
    items,
    itemsTotal: Math.max(items.length, int(raw.items_total)),
    truncated: Boolean(raw.truncated),
    overrides,
    overrideTotal: Math.max(overrides.length, int(raw.override_total)),
    overrideTruncated: Boolean(raw.override_truncated),
    asOf: str(raw.as_of),
    nextPeriodStudents: int(raw.next_period_students),
    nextPeriodDeltaTotal: int(raw.next_period_delta_total),
    lessonsLostTotal: int(raw.lessons_lost_total),
  };
}

// ── The rows of the table ──────────────────────────────────────────────────

export type RowTone = "worse" | "better" | "plain";

/** «Долг · 0 сум → 100 000 сум · +100 000 сум»: one fact of one student in the table. */
export interface WhatIfRow {
  key: string;
  label: string;
  before: string;
  after: string;
  /** «+100 000 сум» / «−2 урока» / «−5 дней»; null when the change has no size (a unit of the price). */
  delta: string | null;
  tone: RowTone;
}

export interface WhatIfStudent {
  id: string;
  name: string;
  /** The server's sentence about a student who has no row of numbers (counted by the server, never dropped silently). */
  fallback: string | null;
  rows: WhatIfRow[];
}

const NONE = "—";
const sumWord = (value: number): string => formatMoney(value);
/** One date format in the whole window: «ДД.ММ.ГГГГ» (a table and a record, UX pack §1). */
const dateOrNone = (iso: string | null): string => (iso ? formatRecordWhen(iso) : NONE);
const signedCount = (delta: number, unit: (n: number) => string): string => `${delta < 0 ? "−" : "+"}${Math.abs(delta)} ${unit(Math.abs(delta))}`;
const sumTone = (delta: number, risesIsWorse: boolean): RowTone => (delta === 0 ? "plain" : (delta > 0) === risesIsWorse ? "worse" : "better");

/** «Долг 0 → 100 000» is worse for the student when it rises; «Аванс», «Оплачено до», «Оплачено уроков» when they fall. */
export function whatIfStudentOf(item: WhatIfItem): WhatIfStudent {
  const rows: WhatIfRow[] = [];
  const push = (row: WhatIfRow) => rows.push(row);
  if (item.debt_before !== item.debt_after) {
    const delta = item.debt_after - item.debt_before;
    push({ key: "debt", label: "Долг", before: sumWord(item.debt_before), after: sumWord(item.debt_after), delta: formatSignedMoney(delta), tone: sumTone(delta, true) });
  }
  if (item.advance_before !== item.advance_after) {
    const delta = item.advance_after - item.advance_before;
    push({ key: "advance", label: "Аванс", before: sumWord(item.advance_before), after: sumWord(item.advance_after), delta: formatSignedMoney(delta), tone: sumTone(delta, false) });
  }
  if (item.paid_until_before !== item.paid_until_after) {
    const days = item.paid_until_before && item.paid_until_after ? daysBetween(item.paid_until_before, item.paid_until_after) : 0;
    push({
      key: "paid-until",
      label: "Оплачено до",
      before: dateOrNone(item.paid_until_before),
      after: dateOrNone(item.paid_until_after),
      delta: days !== 0 ? `${days < 0 ? "−" : "+"}${daysLabel(Math.abs(days))}` : null,
      tone: days === 0 ? "plain" : days < 0 ? "worse" : "better",
    });
  }
  const lb = item.lessons_before;
  const la = item.lessons_after;
  if (lb && la) {
    if (lb.covered !== la.covered) {
      const delta = la.covered - lb.covered;
      push({ key: "covered", label: "Оплачено уроков", before: String(lb.covered), after: String(la.covered), delta: signedCount(delta, lessonsWord), tone: sumTone(delta, false) });
    }
    if (lb.left !== la.left) {
      const delta = la.left - lb.left;
      push({ key: "left", label: "Осталось уроков", before: String(lb.left), after: String(la.left), delta: signedCount(delta, lessonsWord), tone: sumTone(delta, false) });
    }
  }
  const next = item.next_period;
  if (next) {
    push({
      key: "next-period",
      // a package has no border of a period: the first package of the new price, its day is a forecast by the schedule
      label: next.package ? `Следующий пакет (≈ с ${formatDayMonthRu(next.period_from)})` : `Следующий период с ${formatRecordWhen(next.period_from)}`,
      before: sumWord(next.amount_before),
      after: sumWord(next.amount_after),
      delta: formatSignedMoney(next.difference),
      tone: sumTone(next.difference, true),
    });
  }
  // a price window says its day ONCE, over the table (`whatIfAsOfText`), not under every student
  return { id: item.membership_id, name: item.student_name, fallback: rows.length === 0 ? item.text || null : null, rows };
}

/** The students of a window that really move (a student with nothing to show is not listed). */
export function whatIfStudents(window: WhatIfWindow | null | undefined): WhatIfStudent[] {
  if (!window) return [];
  return window.items.map((item) => whatIfStudentOf(item)).filter((student) => student.rows.length > 0 || student.fallback !== null);
}

/** «ещё 14 учеников» under a truncated list; null when the list is whole. */
export function whatIfMoreText(window: WhatIfWindow | null | undefined): string | null {
  if (!window || !window.truncated) return null;
  const rest = window.itemsTotal - window.items.length;
  return rest > 0 ? `и ещё ${rest} ${pluralRu(rest, "ученик", "ученика", "учеников")}` : null;
}

/** «Остальные ученики с индивидуальной ценой: ещё 3»; null when the list is whole. */
export function overrideMoreText(window: WhatIfWindow | null | undefined): string | null {
  if (!window || !window.overrideTruncated) return null;
  const rest = window.overrideTotal - window.overrides.length;
  return rest > 0 ? `и ещё ${rest}` : null;
}

/** The totals under the table - SUMS over the students (not a repeat of a row): the next period in all, the lessons lost. */
export interface WhatIfTotal { key: string; label: string; value: string }

export function whatIfTotals(window: WhatIfWindow | null | undefined): WhatIfTotal[] {
  if (!window) return [];
  const out: WhatIfTotal[] = [];
  if (window.lessonsLostTotal > 0) out.push({ key: "lessons", label: "Оплаченных уроков станет меньше", value: `на ${window.lessonsLostTotal}` });
  if (window.nextPeriodStudents > 0) {
    out.push({ key: "next-period", label: `Следующий период ${window.nextPeriodDeltaTotal >= 0 ? "дороже" : "дешевле"} в сумме, ${window.nextPeriodStudents} ${pluralRu(window.nextPeriodStudents, "ученик", "ученика", "учеников")}`, value: formatSignedMoney(window.nextPeriodDeltaTotal) });
  }
  return out.map((total) => ({ ...total, label: tidyMoneyText(total.label), value: tidyMoneyText(total.value) }));
}

/** The line of a student with an individual price: «Юсупов Бек · 250 000 сум · цена группы 600 000 → 700 000 сум; число не меняется». */
export function overrideLine(student: OverrideStudent): string {
  const group = student.group_price_before !== null && student.group_price_after !== null && student.group_price_before !== student.group_price_after
    ? ` · цена группы ${formatMoney(student.group_price_before)} → ${formatMoney(student.group_price_after)}`
    : "";
  return tidyMoneyText(`${student.student_name} · ${formatMoney(student.price)}${group}`);
}

/** The title over the individual prices: they do not follow the change. */
export const OVERRIDES_TITLE = "Индивидуальная цена — не меняется";

/** The day the price reaches the student - for the caption over the table.  The window of ONE student's individual price says it in its own words (`single`). */
export function whatIfAsOfText(window: WhatIfWindow | null | undefined, single = false): string | null {
  if (!window?.asOf) return null;
  return single ? `Числа — на ${formatDateRu(window.asOf)}, когда начнёт действовать цена ученика` : `Числа — на ${formatDateRu(window.asOf)}, когда цена дойдёт до учеников`;
}

/** The line over the table: HOW MANY the change moves - the rows say who and by how much, so the sentence of the server is not repeated (one fact - once). */
export function whatIfCaption(window: WhatIfWindow | null | undefined): string | null {
  if (!window || window.items.length === 0) return null;
  // the students that are drawn + those the server counted beyond its cut of the list
  const n = whatIfStudents(window).length + Math.max(0, window.itemsTotal - window.items.length);
  return `Изменится у ${n} ${pluralRu(n, "ученика", "учеников", "учеников")}`;
}

// ── The window of a change of the billing mode (its body is `regime-preview.ts` / `RegimeOutcome`) ──

/** What the owner is changing: the way to count (a mode / a shared month), the day of the shared month, the size of a package. */
export type RegimeChangeKind = "mode" | "day" | "package";

export function regimeChangeKind(changes: Record<string, unknown>): RegimeChangeKind {
  if ("period_mode" in changes || "billing_anchor" in changes) return "mode";
  if ("billing_day" in changes) return "day";
  return "package";
}

export const REGIME_WINDOW: Record<RegimeChangeKind, { title: string; primary: string }> = {
  mode: { title: "Изменить способ оплаты?", primary: "Изменить способ оплаты" },
  day: { title: "Изменить день общего месяца?", primary: "Изменить день" },
  package: { title: "Изменить размер пакета?", primary: "Изменить размер пакета" },
};
/** The saving returns the way that acted before today's one: the question and the buttons of the frame R5. */
export const REGIME_CANCEL_COPY = { title: "Вернуть прежний способ оплаты?", primary: "Вернуть прежний способ" };
export const REGIME_HINT_LINE = "Идущий период ученика не меняется — новый способ начнётся со следующего.";
export const REGIME_WAIT_WHY = "Кнопка включится, когда будет посчитано, что изменится";
