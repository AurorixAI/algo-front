/**
 * O9 / F6 (LOGIC-B): the report of the Excel import - what was skipped and why, the counters, the blocking issues, the CSV of the report.
 * Pure: no React, no network.
 */
import { neutralizeFormula } from "./csv";
import { opsErrorCode } from "./ops-errors";
import { pluralRu, type PluralForms } from "./plural";
import type { ImportCountsB, ImportIssueB, ImportSkipped } from "./ops-b-types";

/** The counters of the file that the screen reads (all of them come from the server: `students_*` of `counts`). */
export interface ImportOutcomeInput {
  added: number;
  unchanged: number;
  skipped: number;
  /** Of `skipped`: lost to a failure. */
  failed: number;
  total: number;
  /** Students whose row carried an opening balance. */
  openings: number;
}

export type ImportOutcomeTone = "success" | "warning" | "neutral";

export interface ImportOutcome {
  tone: ImportOutcomeTone;
  title: string;
  /** The second line; empty when there is nothing to say. */
  sub: string;
}

const STUDENTS: PluralForms = ["ученик", "ученика", "учеников"];
const ROWS: PluralForms = ["строка", "строки", "строк"];

export function importOutcomeInput(counts: ImportCountsB): ImportOutcomeInput {
  return {
    added: counts.students_enrolled,
    unchanged: counts.students_unchanged,
    skipped: counts.students_skipped,
    failed: counts.students_failed,
    total: counts.students_total,
    openings: counts.openings ?? 0,
  };
}

type LeftCounts = Pick<ImportCountsB, "students_enrolled" | "teachers_new" | "groups_new" | "students_skipped"> & { students_pending?: number };

/** SPEC 45.2 / 51.2: a repeated look at the file finds nothing to ADD - no student to add, no new teacher, no new group, no row that still waits for an answer (the counts are the server's). */
export const nothingToAdd = (counts: LeftCounts): boolean =>
  counts.students_enrolled === 0 && (counts.teachers_new ?? 0) === 0 && (counts.groups_new ?? 0) === 0 && (counts.students_pending ?? 0) === 0;

/**
 * SPEC 48.3 / 80.2: the ONE rule of the footer of the step `review` - «Закрыть» is the main button and there is no «Подтвердить импорт»: the file looked at again was said to be written (`lostDone`), or the file is checked (`ok`), nothing
 * is counting, there is no error of the count, no row waits for an answer, no write of the centre is on (`waiting`) and the server's counts have nothing to add (`nothingToAdd`; rows only skipped are the same).  Nothing else decides it.
 */
export const closeIsTheWay = (s: { lostDone: boolean; ok: boolean; counting: boolean; error: boolean; unanswered: number; waiting: boolean; counts: LeftCounts | undefined }): boolean =>
  s.lostDone || (s.ok && !s.counting && !s.error && s.unanswered === 0 && !s.waiting && s.counts !== undefined && nothingToAdd(s.counts));

/** SPEC 70.2.2: «всё уже записано» is said only when nothing is left to add AND no row of the file was skipped (`students_skipped` = 0): a skipped row is not written. */
export const nothingToWrite = (counts: LeftCounts): boolean => nothingToAdd(counts) && (counts.students_skipped ?? 0) === 0;

/** SPEC 70.2.2: nothing is left to add but rows were skipped: ONE sentence with the same number as the counter «Будет пропущено»; the reasons are in the list below (no codes on the screen). */
export const notAddedWords = (skipped: number): string => `Больше добавлять нечего. Пропущено: ${skipped} — причины ниже`;

/**
 * The state of the result window: the tone, the title and the second line (the table of the spec 13.1; `total = added + unchanged + skipped`).
 * The window shows it only after a write the server accepted (`ok = true`): nothing waits for an answer then.
 */
export function importOutcome({ added, unchanged, skipped, failed, total, openings }: ImportOutcomeInput): ImportOutcome {
  // SPEC 46.5: the first words of a line start with a capital, what follows «·» with a small letter
  const line = (...parts: string[]) => parts.filter(Boolean).map((part, i) => (i === 0 ? part.charAt(0).toUpperCase() : part.charAt(0).toLowerCase()) + part.slice(1)).join(" · ");
  const already = unchanged > 0 ? `Уже в своих группах: ${unchanged}` : "";
  const notAdded = `Пропущено: ${skipped}${failed > 0 ? `, из них ${failed} — из-за сбоя` : ""}`;
  if (added > 0 && skipped === 0) {
    const opened = openings > 0 ? `Оплата или долг из файла внесены: ${openings} ${pluralRu(openings, STUDENTS)}` : "";
    return { tone: "success", title: `Готово: добавлено ${added}`, sub: line(already, opened) };
  }
  if (added > 0) {
    return { tone: "warning", title: `Добавлено ${added} из ${total}`, sub: line(already, notAdded) };
  }
  if (skipped > 0) {
    return { tone: "warning", title: "Никто не добавлен", sub: line(already, notAdded) };
  }
  const everyone = unchanged === 1 ? "Ученик уже в своей группе" : `Все ${unchanged} ${pluralRu(unchanged, STUDENTS)} уже в своих группах`;
  return { tone: "neutral", title: "Новых записей нет", sub: unchanged > 0 ? everyone : "" };
}

/** One line of the list of reasons: «{группа} — {reason}» with the rows of the file under it. */
export interface ImportReasonGroup {
  key: string;
  /** The words of the line without the count: «Математика 7 — {reason}». */
  text: string;
  /** What follows the count of the line («. Загрузите файл ещё раз — …»); empty for a reason. */
  tail: string;
  rows: ImportSkipped[];
  failed: boolean;
}

export const IMPORT_FAILED_TEXT = "Сбой при обработке";
export const IMPORT_FAILED_TAIL = ". Загрузите файл ещё раз — уже добавленные ученики пропустятся";

/** «2 ученика» / «1 строка»: the count of a line of the list. */
export function importReasonCount(group: ImportReasonGroup): string {
  const n = group.rows.length;
  return `${n} ${pluralRu(n, group.failed ? ROWS : STUDENTS)}`;
}

/** The refused rows grouped by (group, reason) in the order of the file; the failed rows - ONE group, first; the informational rows are not here. */
export function importReasonGroups(skipped: ImportSkipped[] | undefined): ImportReasonGroup[] {
  const groups = new Map<string, ImportReasonGroup>();
  const failed: ImportSkipped[] = [];
  for (const row of skipped ?? []) {
    if (row.kind === "info") continue;
    if (row.kind === "failed") { failed.push(row); continue; }
    const key = `${row.group ?? ""}\u0000${row.reason}`;
    const found = groups.get(key);
    if (found) found.rows.push(row);
    else groups.set(key, { key, text: row.group ? `${row.group} — ${row.reason}` : row.reason, tail: "", rows: [row], failed: false });
  }
  const head: ImportReasonGroup[] = failed.length > 0 ? [{ key: "failed", text: IMPORT_FAILED_TEXT, tail: IMPORT_FAILED_TAIL, rows: failed, failed: true }] : [];
  return [...head, ...groups.values()];
}

/** One line of the notice of warnings: the text and the rows of the file it is about (empty for a warning of a group or of the file: row 0). */
export interface ImportWarningLine { text: string; rows: number[]; /** S-Z 4: the names of the groups of ONE folded line «У N групп нет цены — …» (natural order); absent for any other line. */ names?: string[] }

/** How many rows a folded line names before «и ещё N» (a file of 300 rows with the same warning is one short line, not a wall). */
export const IMPORT_WARNING_ROWS_SHOWN = 10;

/**
 * The warnings in the words of the server, the SAME text of several rows in ONE line («{текст} · строки 3, 4, 5»; one row: «Строка 3: {текст}»).
 * A warning of a group or of the file (row 0) stands as it is; the order is the order of the first appearance.
 */
export function importWarningLines(issues: ImportIssueB[]): ImportWarningLine[] {
  const lines: ImportWarningLine[] = [];
  const byText = new Map<string, ImportWarningLine>();
  const noPrice = new Map<string, { names: Set<string>; line: ImportWarningLine }>();
  for (const issue of issues) {
    // S-Z 4: «{группа}: у группы нет цены — …» of many groups is ONE line with the names inside (the tail is the server's words); a message that cannot be read stays a line of its own
    const lost = issue.row <= 0 && issue.code === GROUP_NO_PRICE_CODE ? noPriceParts(issue.message) : null;
    if (lost) {
      const known = noPrice.get(lost.tail);
      if (known) { known.names.add(lost.name); continue; }
      const line: ImportWarningLine = { text: issue.message, rows: [] };
      noPrice.set(lost.tail, { names: new Set([lost.name]), line });
      lines.push(line);
      continue;
    }
    if (issue.row <= 0) { lines.push({ text: issue.message, rows: [] }); continue; }
    const found = byText.get(issue.message);
    if (found) { if (!found.rows.includes(issue.row)) found.rows.push(issue.row); continue; }
    const line = { text: issue.message, rows: [issue.row] };
    byText.set(issue.message, line);
    lines.push(line);
  }
  for (const [tail, { names, line }] of noPrice) {
    if (names.size < 2) continue;
    line.names = [...names].sort((a, b) => a.localeCompare(b, "ru", { numeric: true }));
    line.text = names.size % 10 === 1 && names.size % 100 !== 11 ? `У ${names.size} группы нет цены — ${tail}` : `У ${names.size} групп нет цены — ${tail}`;
  }
  return lines;
}

const GROUP_NO_PRICE_CODE = "GROUP_NO_PRICE";
/** The ONE place where the front reads a message of the server: the server sends the group only inside the sentence («{группа}: у группы нет цены — …», no field of its own); a message of another shape is not read (null). */
const NO_PRICE_MARKER = ": у группы нет цены — ";
function noPriceParts(message: string): { name: string; tail: string } | null {
  const at = message.indexOf(NO_PRICE_MARKER);
  const tail = at > 0 ? message.slice(at + NO_PRICE_MARKER.length).trim() : "";
  return tail ? { name: message.slice(0, at).trim(), tail } : null;
}

/** The words of one line of warnings. */
export function importWarningText(line: ImportWarningLine): string {
  if (line.rows.length === 0) return line.text;
  if (line.rows.length === 1) return `Строка ${line.rows[0]}: ${line.text}`;
  const shown = line.rows.slice(0, IMPORT_WARNING_ROWS_SHOWN).join(", ");
  const rest = line.rows.length - IMPORT_WARNING_ROWS_SHOWN;
  return `${line.text} · строки ${shown}${rest > 0 ? ` и ещё ${rest}` : ""}`;
}

export const IMPORT_BUSY_TEXT = "Импорт уже выполняется. Подождите минуту";

export function importErrorText(error: unknown, fallback: string): string {
  if (opsErrorCode(error) === "IMPORT_IN_PROGRESS") return IMPORT_BUSY_TEXT;
  return (error instanceof Error && error.message.trim()) || fallback;
}

/** A blocking issue of the teacher check, worded for the screen (the server texts already follow the spec; the code picks the lead). */
export function issueText(issue: ImportIssueB): string {
  const where = `${issue.sheet}, строка ${issue.row}${issue.field ? ` · ${issue.field}` : ""}`;
  return `${where}: ${issue.message}`;
}

/** 55.4э: the words of the server carry a non-breaking hyphen (U+2011) and non-breaking spaces (a look on the screen); a FILE holds plain «-» and plain spaces (a search in Excel finds «7-Б»). */
const plainCharacters = (text: string): string => text.replace(/[\u2010-\u2012]/g, "-").replace(/[\u00a0\u202f]/g, " ");

function csvCell(value: unknown): string {
  // the student / group names come from the teacher's uploaded sheet: a «=HYPERLINK(...)» there must not run in Excel
  const text = value === null || value === undefined ? "" : typeof value === "number" ? String(value) : neutralizeFormula(plainCharacters(String(value)));
  return /[";\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/**
 * The report as CSV (semicolon-separated, with a BOM: Excel opens it in the right encoding).
 * Columns: лист, строка, ученик, группа, причина.  The informational rows are included; the reason is the server's `message` (the whole sentence).
 */
export function importReportCsv(skipped: ImportSkipped[] | undefined): string {
  const head = ["Лист", "Строка", "Ученик", "Группа", "Причина"];
  const lines = [head, ...(skipped ?? []).map((row) => [row.sheet, row.row, row.student ?? "", row.group ?? "", row.message])];
  return `﻿${lines.map((line) => line.map(csvCell).join(";")).join("\r\n")}\r\n`;
}

export const IMPORT_REPORT_FILENAME = "import-report.csv";
export const IMPORT_REPORT_BUTTON = "Скачать отчёт";
