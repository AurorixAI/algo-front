/**
 * REGIME-PREVIEW: the answer of the server about a change of the way of payment (`regime_impact` of the dry run of `PUT /org/settings/payments`, and the same in `details` of the journal record)
 * as the screen reads it.  The sums, the dates, the words of a part («9 уроков из 13») and the head sentence are the server's; this file only arranges them for the window and the journal
 * (the words that stand around them are the screen's: the chip of a reason, «с 01.01 — 800 000 сум»).  Pure: no React, no network.
 */
import { formatDayMonthRu } from "./business-time";
import { formatMoney, formatSignedMoney, groupDigits, NBSP } from "./money-format";
import { pluralRu } from "./plural";

/** The way before for a student: a period (calendar ways) or a package that is paid but not begun («пакет из 10 уроков — 500 000 сум, начнётся с первого урока»: the text is the server's). */
export interface RegimePeriodWithout { kind: "period"; from: string; to: string; amount: number; next_charge_on: string | null }
export interface RegimePackageWithout { kind: "package"; package_size: number; amount: number; text: string }
export type RegimeWithout = RegimePeriodWithout | RegimePackageWithout;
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
  /** A package takes part (the old way or the new one): its price and the words of its unit before / after («месяц, 13 уроков» → «пакет, 12 уроков»). */
  price_amount: number | null;
  unit_before: string | null;
  unit_after: string | null;
  package_from: string | null;
  /** The day of the switch depends on the lessons not marked yet (the server groups the rows by it too). */
  depends_on_marks: boolean;
}
/** `student_names` are COMPLETE and in the order of the server (it sorts them). */
/** `names_more`: the names beyond the cut of the journal (50 a row); the window has the complete names and 0 here. */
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
  pause_until: string | null;
  paid_until_before: string | null;
  paid_until_after: string | null;
  advance_after: number | null;
  lessons_paid_after: number | null;
  lessons_paid_before: number | null;
  advance_before: number | null;
  debt_after: number | null;
  /** The sentence of the server about the paid package / the advance / the debt: shown as it is. */
  advance_text: string | null;
}
/** One side of a row of the return: what the student is charged NOW and what he would be charged AFTER the return (a period, a package or nothing). */
export interface CancelSide { kind: "period" | "package" | "nothing"; from: string | null; to: string | null; /** what is charged (a package too); the price of a package is `price` */ amount: number | null; price: number | null; part_text: string; package_size: number | null; state: string | null; text: string }
export interface CancelRow { group_id: string; group_name: string; students: number; student_names: string[]; names_more: number; now: CancelSide; after_cancel: CancelSide }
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
  /** Students whose first lessons before today are not marked: the day of the switch may become exact after the marks. */
  unmarked_before_students: number;
  cancel_rows: CancelRow[];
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
    without: w && w.kind === "package" ? { kind: "package", package_size: num(w.package_size), amount: num(w.amount), text: String(w.text ?? "") }
      : w && str(w.from) ? { kind: "period", from: str(w.from)!, to: str(w.to) ?? str(w.from)!, amount: num(w.amount), next_charge_on: str(w.next_charge_on) } : null,
    after_first: f && str(f.from) ? { from: str(f.from)!, to: str(f.to) ?? str(f.from)!, amount: num(f.amount), part_text: String(f.part_text ?? "") } : null,
    after_next: n && str(n.from) ? { from: str(n.from)!, amount: num(n.amount), unit_text: String(n.unit_text ?? "") } : null,
    per_lesson_before: maybeNum(r.per_lesson_before),
    per_lesson_after: maybeNum(r.per_lesson_after),
    per_lesson_delta: maybeNum(r.per_lesson_delta),
    per_lesson_percent: maybeNum(r.per_lesson_percent),
    price_amount: maybeNum(r.price_amount),
    unit_before: str(r.unit_before),
    unit_after: str(r.unit_after),
    package_from: str(r.package_from),
    depends_on_marks: Boolean(r.depends_on_marks),
  };
}

function side(raw: unknown): CancelSide {
  const s = obj(raw) ?? {};
  const kind = ["period", "package"].includes(String(s.kind)) ? (s.kind as "period" | "package") : "nothing";
  return { kind, from: str(s.from), to: str(s.to), amount: maybeNum(s.amount), price: maybeNum(s.price), part_text: String(s.part_text ?? ""), package_size: maybeNum(s.package_size), state: str(s.state), text: String(s.text ?? "") };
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
    pause_until: str(s.pause_until),
    paid_until_before: str(s.paid_until_before),
    paid_until_after: str(s.paid_until_after),
    advance_after: maybeNum(s.advance_after),
    lessons_paid_after: maybeNum(s.lessons_paid_after),
    lessons_paid_before: maybeNum(s.lessons_paid_before),
    advance_before: maybeNum(s.advance_before),
    debt_after: maybeNum(s.debt_after),
    advance_text: str(s.advance_text),
  }));
  const cancel_rows = list(r.cancel_rows).map((c) => ({
    group_id: String(c.group_id ?? ""),
    group_name: String(c.group_name ?? ""),
    students: num(c.students),
    student_names: Array.isArray(c.student_names) ? c.student_names.map(String) : [],
    names_more: num(c.names_more),
    now: side(c.now),
    after_cancel: side(c.after_cancel),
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
    unmarked_before_students: num(r.unmarked_before_students),
    cancel_rows,
  };
}

// ── the window: its kinds and its words (the ONE place of the texts of «Изменить способ оплаты?») ──

/** What the owner is changing: the way to count (a mode / a shared month), the day of the shared month, the size of a package. */
export type RegimeChangeKind = "mode" | "day" | "package";

export function regimeChangeKind(changes: Record<string, unknown>): RegimeChangeKind {
  if ("period_mode" in changes || "billing_anchor" in changes) return "mode";
  if ("billing_day" in changes) return "day";
  return "package";
}

export const REGIME_WINDOW: Record<RegimeChangeKind, { title: string; primary: string; saved: string }> = {
  mode: { title: "Изменить способ оплаты?", primary: "Изменить способ оплаты", saved: "Способ оплаты изменён" },
  day: { title: "Изменить день общего месяца?", primary: "Изменить день", saved: "День общего месяца изменён" },
  package: { title: "Изменить размер пакета?", primary: "Изменить размер пакета", saved: "Размер пакета изменён" },
};
/** The saving returns the way that acted before today's one: the question and the buttons of the frame R5. */
export const REGIME_CANCEL_COPY = { title: "Вернуть прежний способ оплаты?", primary: "Вернуть прежний способ", keep: "Оставить смену", saved: "Смена способа оплаты отменена" };
/** The name of the window while the calculation runs (the final question is put together with the content: the heading does not jump). */
export const REGIME_NEUTRAL_TITLE = "Способ оплаты";
/** The one sentence about when a new way begins: the subtitle of the window and the hint under the choice on the page. */
export const REGIME_HINT_LINE = "Идущий период ученика не меняется — новый способ начнётся со следующего.";

// ── words ───────────────────────────────────────────────────────────────────

const glue = (text: string): string => text.replace(/ /g, NBSP);
const JOIN = "⁠";
/** «11.12–31.12» (the word joiner keeps the dash with its numbers); one day alone when the border is the same. */
export const rangeText = (from: string, to: string | null): string => (!to || to === from ? formatDayMonthRu(from) : `${formatDayMonthRu(from)}${JOIN}–${JOIN}${formatDayMonthRu(to)}`);
/** «с 01.01 — 800 000 сум»: a piece that never breaks. */
const fromSum = (from: string, amount: number): string => `с${NBSP}${formatDayMonthRu(from)}${NBSP}—${NBSP}${formatMoney(amount)}`;
/** The same piece in a narrow cell: «с 01.01 —» and the sum are two pieces that never break inside, the line may break between them. */
const fromSumWrapping = (from: string, amount: number): string => `с${NBSP}${formatDayMonthRu(from)}${NBSP}— ${formatMoney(amount)}`;
const cap = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);
const low = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);
/** The pieces put together by the screen into sentences: every piece after the first begins with a capital letter (the words of the server are not changed in their meaning, only their first letter after a full stop). */
export const sentences = (pieces: string[]): string => pieces.filter(Boolean).map((piece, i) => (i === 0 ? piece : cap(piece))).join(". ");
/** After «у»: «у 1 ученика», «у 6 учеников». */
const studentsOf = (n: number): string => `${n} ${pluralRu(n, "ученика", "учеников", "учеников")}`;
const students = (n: number): string => `${n} ${pluralRu(n, "ученик", "ученика", "учеников")}`;
export const studentsText = students;
const groupsText = (n: number): string => `${n} ${pluralRu(n, "группа", "группы", "групп")}`;
export const moreGroupsLabel = (n: number): string => `Ещё ${groupsText(n)}`;

/** The package in the window: the line says how a package is closed and, when every group starts it the same way, when. */
export function basisLine(impact: RegimeImpact, hasPackage: boolean): { text: string; hint: string } | null {
  if (hasPackage && impact.partial_basis === "none") {
    const starts = new Set(impact.sections.flatMap((s) => s.rows.map((r) => r.package_from)).filter((v): v is string => v !== null));
    const start = starts.size === 1 ? `; ${packageStartWords([...starts][0])}` : "";
    return { text: `Пакет закрывается проведёнными уроками, а не датами${start}`, hint: "Пакет закрывается проведёнными уроками, а не датами: новый способ начнётся с первого урока после дня перехода." };
  }
  const base = { lessons: "по доле уроков", days: "по доле дней", mixed: "по доле уроков", none: "" }[impact.partial_basis];
  if (!base) return null;
  const text = `За неполный период — ${base}${impact.per_lesson_changes ? "" : "; цена урока прежняя"}`;
  const day = impact.all_pay_day;
  const mixed = impact.partial_basis === "mixed" ? "В группах без расписания — по дням. " : "";
  const hint = day
    ? `${mixed}В день перехода начислят за неполный период, ${day}-го числа — за первый полный месяц. У ученика два начисления подряд, но каждое — за свои уроки.`
    : `${mixed}В день перехода начислят за неполный период, дальше — за полный период. У ученика два начисления подряд, но каждое — за свои уроки.`;
  return { text, hint };
}

/** «начнётся с первого урока после 10.12» from the server's «с первого урока после 10.12». */
export const packageStartWords = (packageFrom: string): string => `начнётся ${low(packageFrom)}`;

export const unchangedLine = (n: number): string => ["У", studentsOf(n), "суммы и дни начисления те же"].join(" ");   // the array form is pinned by the guard of «число и сум» (money-vocabulary): a template would put «сум…» after a count
export const alreadyNewLine = (n: number): string => (n === 1
  ? "У 1 ученика новый способ уже действует — его строка ниже считается от следующего периода"
  : `У ${studentsOf(n)} новый способ уже действует — их строки ниже считаются от следующего периода каждого`);
export const replacesLine = (words: string): string => `Сегодня уже сохранена смена на ${words} — она будет заменена`;
/** The quiet line over the list: lessons that have passed are not marked, so a day of the switch may move (the hint holds the rule: the lessons that began before the SAVING decide). */
export const unmarkedLine = (n: number): string => `У ${studentsOf(n)} есть неотмеченные прошедшие уроки — после отметки день перехода может уточниться`;
export const UNMARKED_HINT = "Начат ли пакет, решают уроки, начавшиеся до сохранения смены. Если урок отметят позже, книга пересчитается.";
/** The note beside the day of the switch of a row whose day waits for marks. */
export const MARKS_NOTE = "уточнится после отметки";
export const STALE_LINE = "Расчёт ниже устарел";
/** The code of the refusal of the server that asks for a new calculation (the day of the calculation is not today). */
export const REGIME_STALE_CODE = "REGIME_PREVIEW_STALE";
/** The line of the day of the calculation: the window counts by the schedule of today, the journal keeps the day of the record. */
export const computedLine = (impact: RegimeImpact, variant: "window" | "journal" = "window"): string | null => (impact.computed_on ? `Расчёт на ${formatDayMonthRu(impact.computed_on)} по расписанию на ${variant === "journal" ? "тот день" : "сегодня"}` : null);
/** The line of the day of the calculation exists only where there are sums to read. */
export const hasSums = (impact: RegimeImpact): boolean => impact.sections.length > 0 || impact.special.some((s) => s.after_first !== null || s.without !== null);

/** A heading of a part of the list: the name is bold, the count after the dot is quiet (the screen draws the two parts; `*Title` is the same as one string). */
export interface Heading { main: string; count: string }
export const sectionHeading = (section: RegimeSection): Heading => ({ main: `Переход ${formatDayMonthRu(section.switch_on)}`, count: students(section.students) });
export const sectionTitle = (section: RegimeSection): string => `${sectionHeading(section).main} · ${sectionHeading(section).count}`;
export const sectionRight = (section: RegimeSection): string => `начислят ${formatDayMonthRu(section.switch_on)}, с каждого ученика`;

export interface RowCells { withoutSum: string; withoutDates: string; afterSum: string; afterParts: string[]; nextNote: string | null }
export function rowCells(row: RegimeRow): RowCells {
  const f = row.after_first;
  const w = row.without;
  return {
    // a package that is paid but not begun: the words of the server stand in the cell (never «—»)
    withoutSum: w ? (w.kind === "package" ? w.text : formatMoney(w.amount)) : "—",
    withoutDates: w && w.kind === "period" ? rangeText(w.from, w.to) : "",
    afterSum: f ? formatMoney(f.amount) : "—",
    afterParts: f ? [rangeText(f.from, f.to), ...(f.part_text ? [glue(f.part_text)] : [])] : [],
    nextNote: row.after_next && (!w || w.kind === "package" || row.after_next.amount !== w.amount) ? fromSumWrapping(row.after_next.from, row.after_next.amount) : null,
  };
}

// ── a package: the lesson, the columns «Группа / Было / Станет» ────────────────────────────────

export interface Verdict { title: string; delta: string | null; rise: boolean }
/** «Урок подорожает: ≈ 53 846 → 58 333 сум» and «+4 487 сум, +8 %»: the numbers are the server's (`per_lesson_*`, the screen counts nothing); null when the price of a lesson does not move. A percent of 0 is not written. */
export function lessonVerdict(f: Facts): Verdict | null {
  const { per_lesson_before: before, per_lesson_after: after } = f;
  if (before === null || after === null || before === after) return null;
  const rise = after > before;
  const percent = f.per_lesson_percent;
  const percentText = percent !== null && percent !== 0 ? `, ${percent < 0 ? "−" : "+"}${Math.abs(percent)}${NBSP}%` : "";
  const delta = f.per_lesson_delta !== null ? `${formatSignedMoney(f.per_lesson_delta)}${percentText}` : null;
  return { title: `Урок ${rise ? "подорожает" : "подешевеет"}: ≈${NBSP}${groupDigits(String(before))} → ${formatMoney(after)}`, delta, rise };
}

export interface PackageCells { price: string; before: string; after: string }
/** The cells «Было» / «Станет» of a package: the price and the unit of the way before and after — the words are the server's (`unit_before`, `unit_after`). */
export const packageCells = (row: RegimeRow): PackageCells => ({
  price: row.price_amount !== null ? formatMoney(row.price_amount) : "—",
  before: row.unit_before ?? "",
  after: row.unit_after ?? "",
});

/** The groups of a package with ONE lesson price before and after stand under ONE line of the verdict. */
export function packageBlocks(rows: RegimeRow[]): Array<{ verdict: Verdict | null; rows: RegimeRow[] }> {
  const blocks = new Map<string, { verdict: Verdict | null; rows: RegimeRow[] }>();
  for (const row of rows) {
    const key = `${row.per_lesson_before}|${row.per_lesson_after}`;
    const block = blocks.get(key) ?? { verdict: lessonVerdict(row), rows: [] };
    block.rows.push(row);
    blocks.set(key, block);
  }
  return [...blocks.values()];
}

// ── the students «not by the general rule» ──────────────────────────────────────────────────────────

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

/** The pieces of «485 000 сум · 11.12–31.12 · 9 уроков из 13»; the period of a FORECAST day begins with «≈» («≈ 17.12–31.12»). */
const firstParts = (f: RegimeFirst, forecast = false): string[] => [formatMoney(f.amount), `${forecast ? `≈${NBSP}` : ""}${rangeText(f.from, f.to)}`, ...(f.part_text ? [glue(f.part_text)] : [])];
const firstLine = (f: RegimeFirst): string => firstParts(f).join(" · ");

/**
 * What is paid ahead: the day (and the one it was), the rest of the money goes to the next period; a package says the paid lessons.  The words «в счёт следующего периода» are the screen's,
 * not a month got from a date.  `compact` (a line under the header of the reason): «оплачено до 28.02 (вместо 10.03), остаток 215 000 сум».
 */
function paidPhrase(s: RegimeSpecial, compact: boolean): string | null {
  const rest = s.advance_after ? formatMoney(s.advance_after) : null;
  // package to package: the lessons paid first, then the sentence of the advance (it holds its own rest, so the rest is not said twice)
  if (s.advance_text) return s.lessons_paid_after !== null ? sentences([`Оплачено уроков: ${s.lessons_paid_after}`, s.advance_text]) : s.advance_text;
  if (s.lessons_paid_after !== null) return rest ? `Оплачено уроков: ${s.lessons_paid_after}, остаток ${rest}` : `Оплачено уроков: ${s.lessons_paid_after}`;
  if (!s.paid_until_after) return null;
  const was = s.paid_until_before && s.paid_until_before !== s.paid_until_after ? formatDayMonthRu(s.paid_until_before) : null;
  const day = formatDayMonthRu(s.paid_until_after);
  // one whole phrase per case: «вместо …» (in brackets in a compact line) and the rest of the money (told «в счёт следующего периода» outside a compact line)
  if (was && rest) return compact ? `Оплачено до ${day} (вместо ${was}), остаток ${rest}` : `Оплачено до ${day} вместо ${was}, остаток ${rest} — в счёт следующего периода`;
  if (was) return compact ? `Оплачено до ${day} (вместо ${was})` : `Оплачено до ${day} вместо ${was}`;
  if (rest) return compact ? `Оплачено до ${day}, остаток ${rest}` : `Оплачено до ${day}, остаток ${rest} — в счёт следующего периода`;
  return `Оплачено до ${day}`;
}

/** A student who came today: the sums when the server has them, the plain fact when it has not (never «→ —»). */
function joinedToday(s: RegimeSpecial): string {
  const was = s.without ? formatMoney(s.without.amount) : null;
  const now = s.after_first ? formatMoney(s.after_first.amount) : null;
  const fact = "Период, начатый сегодня, будет пересчитан";
  if (was && now) return `${fact}: ${was} → ${now}`;
  if (now) return `${fact}: новая сумма ${now}`;
  return fact;
}

/**
 * The line of a student «not by the general rule»: numbers and dates only (the chip says why).  `compact` is the line under a header of a reason (the general words are in the header):
 * only what is HIS — «оплачено до 28.02 (вместо 10.03), остаток 215 000 сум», his sums, his pause.
 */
export function specialText(s: RegimeSpecial, compact = false): string {
  const day = s.switch_on ? formatDayMonthRu(s.switch_on) : "";
  const paid = paidPhrase(s, compact);
  const next = s.after_next ? fromSum(s.after_next.from, s.after_next.amount) : null;
  const pieces: string[] = [];
  if (s.reason === "no_price") { if (!compact) pieces.push(`${day ? `Переход ${day}. ` : ""}Начислений нет, пока не задана цена`); }
  else if (s.reason === "joined_today") pieces.push(joinedToday(s));
  else if (s.reason === "pause") {
    const zero = s.after_first !== null && s.after_first.amount === 0;
    if (s.pause_until) pieces.push(`Пауза до ${formatDayMonthRu(s.pause_until)}`);
    if (day) pieces.push(`Переход ${day}`);
    if (zero) pieces.push("Уроков до конца периода нет — начислений за него не будет");
    else if (s.after_first) pieces.push(firstLine(s.after_first));
    if (next) pieces.push(cap(next));
  } else if (!(compact && s.reason === "prepaid")) {
    if (s.after_first) pieces.push(`${firstLine(s.after_first)}${s.reason === "override_price" && next ? `; ${next}` : ""}`);
    if (s.reason !== "override_price" && next && s.after_next && (!s.without || s.without.kind === "package" || s.after_next.amount !== s.without.amount)) pieces.push(cap(next));
  }
  if (paid) pieces.push(compact ? low(paid) : paid);
  return sentences(pieces);
}

const isPending = (s: RegimeSpecial): boolean => s.reason === "package_running";

/** The students «not by the general rule» WITHOUT those whose package is still running (they have their own part of the list). */
export const generalSpecial = (impact: RegimeImpact): RegimeSpecial[] => impact.special.filter((s) => !isPending(s));
/** Their count is the server's (`special_by_reason`: before the cut of the list), not the number of the rows that came. */
export const specialCount = (impact: RegimeImpact): number => Object.entries(impact.special_by_reason).reduce((n, [reason, count]) => (reason === "package_running" ? n : n + (count ?? 0)), 0);
export const specialHeading = (impact: RegimeImpact): Heading => ({ main: "Не по общему правилу", count: String(specialCount(impact)) });
export const specialTitle = (impact: RegimeImpact): string => `${specialHeading(impact).main} · ${specialHeading(impact).count}`;
export const reasonCountText = (n: number): string => students(n);

/** The special students by reason in the order of the server (a reason, then a name): the head of a group is the COUNT of the server (the list may be cut), the rows are the ones that came. */
export function specialGroups(impact: RegimeImpact): Array<{ reason: RegimeReason; count: number; rows: RegimeSpecial[] }> {
  const rest = generalSpecial(impact);
  return REASON_ORDER.filter((reason) => reason !== "package_running" && ((impact.special_by_reason[reason] ?? 0) > 0 || rest.some((s) => s.reason === reason))).map((reason) => {
    const rows = rest.filter((s) => s.reason === reason);
    return { reason, count: Math.max(rows.length, impact.special_by_reason[reason] ?? 0), rows };
  });
}

/** A package that is still running: ONE line per group with the same facts; the part is called by the day the new way begins (or by «когда закончится пакет» when there is no day). */
export interface PendingGroup { key: string; group_name: string; names: string[]; verdict: Verdict | null; words: string; after: string[] | null; paid: string | null; /** the day of the switch waits for marks and the sentence of the advance does not say it */ marks: boolean }
export interface PendingPart { heading: Heading; groups: PendingGroup[]; students: number }
export const PENDING_NO_DAY = "Когда закончится пакет";

/** The lesson price is told only when the owner chose a package (`newIsPackage`: the screen knows it from the form and from the record); a calendar way has sums, not a price of a lesson. */
const pendingVerdict = (s: RegimeSpecial, newIsPackage: boolean): Verdict | null => (newIsPackage ? lessonVerdict(s) : null);

export function pendingParts(impact: RegimeImpact, newIsPackage: boolean): PendingPart[] {
  const parts = new Map<string, { switch_on: string | null; forecast: boolean; rows: RegimeSpecial[] }>();
  for (const s of impact.special.filter(isPending)) {
    const key = `${s.switch_on ?? ""}|${s.switch_is_forecast}`;
    const part = parts.get(key) ?? { switch_on: s.switch_on, forecast: s.switch_is_forecast, rows: [] };
    part.rows.push(s);
    parts.set(key, part);
  }
  return [...parts.values()]
    .sort((a, b) => (a.switch_on === null ? 1 : 0) - (b.switch_on === null ? 1 : 0) || String(a.switch_on).localeCompare(String(b.switch_on)))
    .map((part) => {
      const day = part.switch_on ? formatDayMonthRu(part.switch_on) : "";
      const words = !part.switch_on ? "Сумм пока нет: день перехода зависит от последнего урока пакета." : part.forecast ? `Новый способ начнётся ≈${NBSP}с${NBSP}${day}, после последнего урока пакета по расписанию.` : `Новый способ начнётся с ${day}.`;
      const groups = new Map<string, PendingGroup>();
      for (const s of part.rows) {
        const after = s.after_first ? firstParts(s.after_first, part.forecast) : null;
        const paidRaw = paidPhrase(s, false);
        const paid = paidRaw ? cap(paidRaw) : paidRaw;
        const marks = marksNoteFor(s);
        const key = `${s.group_name}|${s.per_lesson_before}|${s.per_lesson_after}|${after ? after.join(" · ") : ""}|${paid ?? ""}|${marks}`;
        const group = groups.get(key) ?? { key, group_name: s.group_name, names: [], verdict: pendingVerdict(s, newIsPackage), words, after, paid, marks };
        group.names.push(s.student_name);
        groups.set(key, group);
      }
      const heading: Heading = { main: !part.switch_on ? PENDING_NO_DAY : `Переход ${part.forecast ? `≈${NBSP}с${NBSP}` : ""}${day}`, count: students(part.rows.length) };
      return { heading, groups: [...groups.values()], students: part.rows.length };
    });
}
/** The students with a running package the server counted beyond its cut of the list. */
export const pendingMore = (impact: RegimeImpact): number => Math.max(0, (impact.special_by_reason.package_running ?? 0) - impact.special.filter(isPending).length);
/** The return of today's saving: the rows by group with «Сейчас / После отмены» (the words of each side are the server's); the names are behind the fold, `names_more` are the ones beyond the cut of the list. */
export const CANCEL_COLS: [string, string, string] = ["Группа", "Сейчас", "После отмены"];
/** The record of the journal is of the past: «До отмены», not «Сейчас». */
export const CANCEL_COLS_JOURNAL: [string, string, string] = ["Группа", "До отмены", "После отмены"];
/**
 * A side of the return written like «Без смены / После смены»: a period is the sum on the first line and, under it, the dates and the part («07.12–31.12 · 11 уроков из 13»); a package is the words of the server
 * («пакет из 10 уроков — 650 000 сум, начнётся с первого урока»); without its words the cell is «—» (the screen writes no sentence about a package itself).
 */
export interface CancelSideCells { sum: string | null; parts: string[]; words: string | null }
export function cancelSideCells(side: CancelSide): CancelSideCells {
  if (side.kind === "period" && side.amount !== null && side.from) return { sum: formatMoney(side.amount), parts: [rangeText(side.from, side.to), ...(side.part_text ? [glue(side.part_text)] : [])], words: null };
  return { sum: null, parts: [], words: side.text.trim() || "—" };
}
/** The note «уточнится после отметки» under a student: not when the server wrote a sentence of the advance (the caution is already inside it). */
export const marksNoteFor = (s: { depends_on_marks: boolean; advance_text: string | null }): boolean => s.depends_on_marks && !(s.advance_text ?? "").trim();
export const moreNamesText = (n: number): string => `и ещё ${n}`;

/** At most 12 groups of a day are drawn; the rest wait behind «Ещё N групп».  A group whose lesson gets dearer and a group with nothing to charge are ALWAYS drawn, whatever their size. */
export const GROUPS_SHOWN = 12;
const mustShow = (row: RegimeRow): boolean => {
  const verdict = lessonVerdict(row);
  return (verdict !== null && verdict.rise) || row.after_first?.amount === 0;
};
export function splitRows(rows: RegimeRow[]): { shown: RegimeRow[]; rest: RegimeRow[] } {
  if (rows.length <= GROUPS_SHOWN) return { shown: rows, rest: [] };
  const priority = rows.filter(mustShow);
  const room = Math.max(0, GROUPS_SHOWN - priority.length);
  const biggest = [...rows].filter((r) => !mustShow(r)).sort((a, b) => b.students - a.students).slice(0, room);
  const keep = new Set([...priority, ...biggest]);
  return { shown: rows.filter((r) => keep.has(r)), rest: rows.filter((r) => !keep.has(r)) };
}

export const SPECIAL_FLAT_MAX = 8;
