/**
 * REGIME-PREVIEW: the answer of the server about a change of the way of payment (`regime_impact` of the dry run of `PUT /org/settings/payments`, and the same in `details` of the journal record)
 * as the screen reads it.  The sums, the dates, the words of a part («9 уроков из 13») and the head sentence are the server's; this file only arranges them for the window and the journal
 * (the words that stand around them are the screen's: the chip of a reason, «с 01.01 — 800 000 сум»).  Pure: no React, no network.
 */
import { addIsoDays, formatDayMonthRu, formatIsoDateLabel } from "./business-time";
import { formatMoney, formatSignedMoney, groupDigits, NBSP } from "./money-format";
import { pluralRu } from "./plural";

export interface RegimeWithout { from: string; to: string; amount: number; next_charge_on: string | null }
export interface RegimeFirst { from: string; to: string; amount: number; part_text: string }
export interface RegimeNext { from: string; amount: number; unit_text: string }

interface Facts {
  without: RegimeWithout | null;
  after_first: RegimeFirst | null;
  after_next: RegimeNext | null;
  per_lesson_before: number | null;
  per_lesson_after: number | null;
  per_lesson_delta: number | null;
  per_lesson_percent: number | null;
  package_from: string | null;
}
export interface RegimeRow extends Facts { group_id: string; group_name: string; students: number; student_names: string[]; names_more: number }
export interface RegimeSection { switch_on: string; students: number; rows: RegimeRow[] }
export type RegimeReason = "override_price" | "prepaid" | "pause" | "no_price" | "package_running" | "joined_today";
export interface RegimeSpecial extends Facts {
  membership_id: string;
  student_name: string;
  group_name: string;
  reason: RegimeReason;
  switch_on: string | null;
  switch_is_forecast: boolean;
  paid_until_before: string | null;
  paid_until_after: string | null;
  advance_after: number | null;
  lessons_paid_after: number | null;
}
export type PartialBasis = "lessons" | "days" | "mixed" | "none";
export interface RegimeImpact {
  students_affected: number;
  unchanged_students: number;
  already_on_new_students: number;
  first_switch: string | null;
  latest_switch: string | null;
  all_pay_from: string | null;
  all_pay_day: number | null;
  partial_basis: PartialBasis;
  per_lesson_changes: boolean;
  computed_on: string | null;
  replaces_today: string | null;
  cancel_today: boolean;
  empty_reason: "empty_centre" | "nobody_changes" | "all_packages_running" | null;
  text: string;
  sections: RegimeSection[];
  special: RegimeSpecial[];
  special_total: number;
  special_truncated: boolean;
  special_by_reason: Partial<Record<RegimeReason, number>>;
}

const num = (value: unknown): number => { const n = Number(value); return Number.isFinite(n) ? Math.round(n) : 0; };
const maybeNum = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null);
const str = (value: unknown): string | null => (typeof value === "string" && value !== "" ? value : null);
const obj = (value: unknown): Record<string, unknown> | null => (value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null);
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter((v): v is Record<string, unknown> => obj(v) !== null) : []);

function facts(r: Record<string, unknown>): Facts {
  const w = obj(r.without);
  const f = obj(r.after_first);
  const n = obj(r.after_next);
  return {
    without: w && str(w.from) ? { from: str(w.from)!, to: str(w.to) ?? str(w.from)!, amount: num(w.amount), next_charge_on: str(w.next_charge_on) } : null,
    after_first: f && str(f.from) ? { from: str(f.from)!, to: str(f.to) ?? str(f.from)!, amount: num(f.amount), part_text: String(f.part_text ?? "") } : null,
    after_next: n && str(n.from) ? { from: str(n.from)!, amount: num(n.amount), unit_text: String(n.unit_text ?? "") } : null,
    per_lesson_before: maybeNum(r.per_lesson_before),
    per_lesson_after: maybeNum(r.per_lesson_after),
    per_lesson_delta: maybeNum(r.per_lesson_delta),
    per_lesson_percent: maybeNum(r.per_lesson_percent),
    package_from: str(r.package_from),
  };
}

/** `null` for anything that is not the new answer (an old record of the journal has no `sections`). */
export function normalizeRegimeImpact(raw: unknown): RegimeImpact | null {
  const r = obj(raw);
  if (!r || !Array.isArray(r.sections)) return null;
  const sections = list(r.sections).map((s) => ({
    switch_on: String(s.switch_on ?? ""),
    students: num(s.students),
    rows: list(s.rows).map((row) => ({
      ...facts(row),
      group_id: String(row.group_id ?? ""),
      group_name: String(row.group_name ?? ""),
      students: num(row.students),
      student_names: Array.isArray(row.student_names) ? row.student_names.map(String) : [],
      names_more: num(row.names_more),
    })),
  }));
  const special = list(r.special).map((s) => ({
    ...facts(s),
    membership_id: String(s.membership_id ?? ""),
    student_name: String(s.student_name ?? ""),
    group_name: String(s.group_name ?? ""),
    reason: String(s.reason ?? "override_price") as RegimeReason,
    switch_on: str(s.switch_on),
    switch_is_forecast: Boolean(s.switch_is_forecast),
    paid_until_before: str(s.paid_until_before),
    paid_until_after: str(s.paid_until_after),
    advance_after: maybeNum(s.advance_after),
    lessons_paid_after: maybeNum(s.lessons_paid_after),
  }));
  const byReason: Partial<Record<RegimeReason, number>> = {};
  const given = obj(r.special_by_reason);
  if (given) for (const [key, value] of Object.entries(given)) byReason[key as RegimeReason] = num(value);
  else for (const s of special) byReason[s.reason] = (byReason[s.reason] ?? 0) + 1;
  return {
    students_affected: num(r.students_affected),
    unchanged_students: num(r.unchanged_students),
    already_on_new_students: num(r.already_on_new_students),
    first_switch: str(r.first_switch),
    latest_switch: str(r.latest_switch),
    all_pay_from: str(r.all_pay_from),
    all_pay_day: maybeNum(r.all_pay_day),
    partial_basis: (["lessons", "days", "mixed"].includes(String(r.partial_basis)) ? r.partial_basis : "none") as PartialBasis,
    per_lesson_changes: Boolean(r.per_lesson_changes),
    computed_on: str(r.computed_on),
    replaces_today: str(r.replaces_today),
    cancel_today: Boolean(r.cancel_today),
    empty_reason: (["empty_centre", "nobody_changes", "all_packages_running"].includes(String(r.empty_reason)) ? r.empty_reason : null) as RegimeImpact["empty_reason"],
    text: String(r.text ?? ""),
    sections,
    special,
    special_total: Math.max(special.length, num(r.special_total)),
    special_truncated: Boolean(r.special_truncated),
    special_by_reason: byReason,
  };
}

// ── words ───────────────────────────────────────────────────────────────────

const glue = (text: string): string => text.replace(/ /g, NBSP);
const JOIN = "⁠";
/** «11.12–31.12» (the word joiner keeps the dash with its numbers); one day alone when the border is the same. */
export const rangeText = (from: string, to: string | null): string => (!to || to === from ? formatDayMonthRu(from) : `${formatDayMonthRu(from)}${JOIN}–${JOIN}${formatDayMonthRu(to)}`);
/** «с 01.01 — 800 000 сум»: a piece that never breaks. */
const fromSum = (from: string, amount: number): string => `с${NBSP}${formatDayMonthRu(from)}${NBSP}—${NBSP}${formatMoney(amount)}`;
/** After «у»: «у 1 ученика», «у 6 учеников». */
const studentsOf = (n: number): string => `${n} ${n % 10 === 1 && n % 100 !== 11 ? "ученика" : "учеников"}`;
const students = (n: number): string => `${n} ${pluralRu(n, "ученик", "ученика", "учеников")}`;
export const studentsText = students;
const groupsText = (n: number): string => `${n} ${pluralRu(n, "группа", "группы", "групп")}`;
export const moreGroupsLabel = (n: number): string => `Ещё ${groupsText(n)}`;

export function basisLine(impact: RegimeImpact, hasPackage: boolean): { text: string; hint: string } | null {
  if (hasPackage && impact.partial_basis === "none") {
    return { text: "Пакет закрывается проведёнными уроками, а не датами", hint: "Пакет закрывается проведёнными уроками, а не датами: новый способ начнётся с первого урока после дня перехода." };
  }
  const base = { lessons: "по доле уроков", days: "по доле дней", mixed: "по доле уроков, в группах без расписания — по дням", none: "" }[impact.partial_basis];
  if (!base) return null;
  const text = `За неполный период — ${base}${impact.per_lesson_changes ? "" : "; цена урока прежняя"}`;
  const day = impact.all_pay_day;
  const hint = day
    ? `В день перехода начислят за неполный период, ${day}-го числа — за первый полный месяц. У ученика два начисления подряд, но каждое — за свои уроки.`
    : "В день перехода начислят за неполный период, дальше — за полный период. У ученика два начисления подряд, но каждое — за свои уроки.";
  return { text, hint };
}

export const unchangedLine = (n: number): string => ["У", studentsOf(n), "суммы и дни начисления те же"].join(" ");
export const alreadyNewLine = (n: number): string => `У ${studentsOf(n)} новый способ уже действует — для них это новый переход`;
export const replacesLine = (words: string): string => `Сегодня уже сохранена смена на ${words} — она будет заменена`;
export const computedLine = (impact: RegimeImpact): string | null => (impact.computed_on ? `Расчёт на ${formatDayMonthRu(impact.computed_on)} по расписанию на сегодня` : null);
/** The line of the day of the calculation exists only where there are sums to read. */
export const hasSums = (impact: RegimeImpact): boolean => impact.sections.length > 0 || impact.special.some((s) => s.after_first !== null || s.without !== null);

export const sectionTitle = (section: RegimeSection): string => `Переход ${formatDayMonthRu(section.switch_on)} · ${students(section.students)}`;
export const sectionRight = (section: RegimeSection): string => `начислят ${formatDayMonthRu(section.switch_on)}, с каждого ученика`;
export const isPackageRow = (row: RegimeRow): boolean => row.after_first === null && row.per_lesson_after !== null;

export interface RowCells { withoutSum: string; withoutDates: string; afterSum: string; afterDates: string; nextNote: string | null }
export function rowCells(row: RegimeRow): RowCells {
  const f = row.after_first;
  const w = row.without;
  return {
    withoutSum: w ? formatMoney(w.amount) : "—",
    withoutDates: w ? rangeText(w.from, w.to) : "",
    afterSum: f ? formatMoney(f.amount) : "—",
    afterDates: f ? `${rangeText(f.from, f.to)}${f.part_text ? ` · ${glue(f.part_text)}` : ""}` : "",
    nextNote: row.after_next && (!w || row.after_next.amount !== w.amount) ? fromSum(row.after_next.from, row.after_next.amount) : null,
  };
}

export interface Verdict { title: string; delta: string | null; rise: boolean }
/** «Урок подорожает: ≈ 53 846 → 58 333 сум» and «+4 487 сум, +8 %»: the numbers are the server's (`per_lesson_*`); null when the price of a lesson does not move. */
export function lessonVerdict(f: Facts): Verdict | null {
  const { per_lesson_before: before, per_lesson_after: after } = f;
  if (before === null || after === null || before === after) return null;
  const rise = after > before;
  const percent = f.per_lesson_percent;
  const delta = f.per_lesson_delta !== null ? `${formatSignedMoney(f.per_lesson_delta)}${percent !== null ? `, ${percent < 0 ? "−" : "+"}${Math.abs(percent)}${NBSP}%` : ""}` : null;
  return { title: `Урок ${rise ? "подорожает" : "подешевеет"}: ≈${NBSP}${groupDigits(String(before))} → ${formatMoney(after)}`, delta, rise };
}

export const REASON_ORDER: RegimeReason[] = ["no_price", "joined_today", "package_running", "pause", "prepaid", "override_price"];
export const REASON_CHIP: Record<RegimeReason, string> = {
  override_price: "Индивидуальная цена", prepaid: "Предоплата вперёд", pause: "Пауза", no_price: "Нет цены", package_running: "Пакет в работе", joined_today: "Пришёл сегодня",
};
export const REASON_WHY: Record<RegimeReason, string> = {
  override_price: "Переходный период и первый общий месяц — от цены ученика.",
  prepaid: "«Оплачено до» сдвинется на более раннюю дату, остаток — в счёт следующего периода.",
  pause: "Переход сдвигается; если на оставшемся куске уроков нет — начислений за него нет.",
  no_price: "Начислений нет, пока не задана цена.",
  package_running: "Новый способ начнётся, когда закончится пакет.",
  joined_today: "Период, начатый сегодня, будет пересчитан.",
};

const firstLine = (f: RegimeFirst): string => `${formatMoney(f.amount)} · ${rangeText(f.from, f.to)}${f.part_text ? ` · ${glue(f.part_text)}` : ""}`;
const monthOf = (iso: string): string => formatIsoDateLabel(addIsoDays(iso, 1), { day: "numeric", month: "long" }).split(" ")[1] ?? "";

function paidPhrase(s: RegimeSpecial): string | null {
  if (s.lessons_paid_after !== null) return `Оплачено уроков: ${s.lessons_paid_after}${s.advance_after ? `, остаток ${formatMoney(s.advance_after)}` : ""}`;
  if (!s.paid_until_after) return null;
  const was = s.paid_until_before && s.paid_until_before !== s.paid_until_after ? ` вместо ${formatDayMonthRu(s.paid_until_before)}` : "";
  const month = monthOf(s.paid_until_after);
  const rest = s.advance_after ? `, остаток ${formatMoney(s.advance_after)} — в счёт ${month ? `${month}` : "следующего периода"}` : "";
  return `Оплачено до ${formatDayMonthRu(s.paid_until_after)}${was}${rest}`;
}

/** The line of a student «not by the general rule»: numbers and dates only (the chip says why). */
export function specialText(s: RegimeSpecial): string {
  const day = s.switch_on ? formatDayMonthRu(s.switch_on) : "";
  const paid = paidPhrase(s);
  const next = s.after_next ? fromSum(s.after_next.from, s.after_next.amount) : null;
  const sentences: string[] = [];
  if (s.reason === "no_price") sentences.push(`${day ? `Переход ${day}. ` : ""}Начислений нет, пока не задана цена`);
  else if (s.reason === "joined_today") sentences.push(`Период, начатый сегодня, будет пересчитан: ${s.without ? formatMoney(s.without.amount) : "—"} → ${s.after_first ? formatMoney(s.after_first.amount) : "—"}`);
  else if (s.reason === "package_running") {
    sentences.push(!s.switch_on ? "Новый способ начнётся, когда закончится пакет" : s.switch_is_forecast ? `Новый способ начнётся ≈${NBSP}с${NBSP}${day}, после последнего урока пакета по расписанию` : `Новый способ начнётся с ${day}`);
    const verdict = lessonVerdict(s);
    if (verdict) sentences.push(`${verdict.title}${verdict.delta ? ` (${verdict.delta})` : ""}`);
  } else if (s.reason === "pause") {
    const zero = s.after_first !== null && s.after_first.amount === 0;
    sentences.push(`Переход ${day}.${zero ? " Уроков до конца периода нет — начислений за него не будет" : s.after_first ? ` ${firstLine(s.after_first)}` : ""}`.replace(/\.$/, ""));
    if (next) sentences.push(next.replace(/^с/, "С"));
  } else {
    sentences.push(s.after_first ? `${firstLine(s.after_first)}${s.reason === "override_price" && next ? `; ${next}` : ""}` : "");
    if (s.reason !== "override_price" && next && s.after_next && (!s.without || s.after_next.amount !== s.without.amount)) sentences.push(next.replace(/^с/, "С"));
  }
  if (paid && s.reason !== "no_price") sentences.push(paid);
  return sentences.filter(Boolean).join(". ");
}

/** The special students by reason in the order of the server (a reason, then a name): the head of a group is the COUNT of the server (the list may be cut), the rows are the ones that came. */
export function specialGroups(impact: RegimeImpact): Array<{ reason: RegimeReason; count: number; rows: RegimeSpecial[] }> {
  return REASON_ORDER.filter((reason) => (impact.special_by_reason[reason] ?? 0) > 0 || impact.special.some((s) => s.reason === reason)).map((reason) => {
    const rows = impact.special.filter((s) => s.reason === reason);
    return { reason, count: Math.max(rows.length, impact.special_by_reason[reason] ?? 0), rows };
  });
}

/** At most 12 groups of a day are drawn (the biggest); the rest wait behind «Ещё N групп». */
export const GROUPS_SHOWN = 12;
export function splitRows(rows: RegimeRow[]): { shown: RegimeRow[]; rest: RegimeRow[] } {
  if (rows.length <= GROUPS_SHOWN) return { shown: rows, rest: [] };
  const keep = new Set([...rows].sort((a, b) => b.students - a.students).slice(0, GROUPS_SHOWN));
  return { shown: rows.filter((r) => keep.has(r)), rest: rows.filter((r) => !keep.has(r)) };
}

export const SPECIAL_FLAT_MAX = 8;
export const specialTitle = (impact: RegimeImpact): string => `Не по общему правилу · ${impact.special_total}`;
export const reasonCountText = (n: number): string => students(n);
