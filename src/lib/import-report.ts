/**
 * O9 / F6 (LOGIC-B): the report of the Excel import - what was skipped and why, the counters, the blocking issues, the CSV of the report.
 * Pure: no React, no network.
 */
import { neutralizeFormula } from "./csv";
import { opsErrorCode } from "./ops-errors";
import { pluralRu, type PluralForms } from "./plural";
import type { ImportCountsB, ImportIssueB, ImportSkipped } from "./ops-b-types";

/** «Уже в этой группе» is information, not a loss: the server marks such rows `kind = "info"`; the list of reasons does not carry them. */
export function isInformational(skipped: ImportSkipped): boolean {
  return skipped.kind === "info";
}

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
  /** Rows that wait for a required answer: `total = added + unchanged + skipped + pending`.  On the step «Готово» it is 0 (the server does not write with an unanswered question). */
  pending?: number;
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
    pending: counts.students_pending ?? 0,
  };
}

/** `total = added + unchanged + skipped + pending` (SPEC 20.2): does the counters of the server add up. */
export function importCountsBalance({ added, unchanged, skipped, total, pending = 0 }: ImportOutcomeInput): boolean {
  return total === added + unchanged + skipped + pending;
}

/**
 * The state of the result window: the tone, the title and the second line (the table of the spec 13.1; `total = added + unchanged + skipped + pending`).
 * `pending` is 0 on the result (the server writes nothing while a question is unanswered); a row that still waits is not «added» and is said so in the second line, never counted as done.
 */
export function importOutcome({ added, unchanged, skipped, failed, total, openings, pending = 0 }: ImportOutcomeInput): ImportOutcome {
  const already = unchanged > 0 ? `Уже в своих группах: ${unchanged}` : "";
  const notAdded = `не добавлено: ${skipped}${failed > 0 ? `, из них ${failed} — из-за сбоя` : ""}`;
  const waiting = pending > 0 ? `ждут ответа: ${pending}` : "";
  if (added > 0 && skipped === 0 && pending === 0) {
    const opened = openings > 0 ? `Оплата или долг из файла внесены: ${openings} ${pluralRu(openings, STUDENTS)}` : "";
    return { tone: "success", title: `Готово: добавлено ${added}`, sub: [already, opened].filter(Boolean).join(" · ") };
  }
  if (added > 0) {
    return { tone: "warning", title: `Добавлено ${added} из ${total}`, sub: [already, skipped > 0 ? notAdded : "", waiting].filter(Boolean).join(" · ") };
  }
  if (skipped > 0 || pending > 0) {
    const head = skipped > 0 ? `Не добавлено: ${skipped}${failed > 0 ? `, из них ${failed} — из-за сбоя` : ""}` : "";
    return { tone: "warning", title: "Никто не добавлен", sub: [already, head, waiting].filter(Boolean).join(" · ") };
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
export interface ImportWarningLine { text: string; rows: number[] }

/** How many rows a folded line names before «и ещё N» (a file of 300 rows with the same warning is one short line, not a wall). */
export const IMPORT_WARNING_ROWS_SHOWN = 10;

/**
 * The warnings in the words of the server, the SAME text of several rows in ONE line («{текст} · строки 3, 4, 5»; one row: «Строка 3: {текст}»).
 * A warning of a group or of the file (row 0) stands as it is; the order is the order of the first appearance.
 */
export function importWarningLines(issues: ImportIssueB[]): ImportWarningLine[] {
  const lines: ImportWarningLine[] = [];
  const byText = new Map<string, ImportWarningLine>();
  for (const issue of issues) {
    if (issue.row <= 0) { lines.push({ text: issue.message, rows: [] }); continue; }
    const found = byText.get(issue.message);
    if (found) { if (!found.rows.includes(issue.row)) found.rows.push(issue.row); continue; }
    const line = { text: issue.message, rows: [issue.row] };
    byText.set(issue.message, line);
    lines.push(line);
  }
  return lines;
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

function csvCell(value: unknown): string {
  // the student / group names come from the teacher's uploaded sheet: a «=HYPERLINK(...)» there must not run in Excel
  const text = value === null || value === undefined ? "" : typeof value === "number" ? String(value) : neutralizeFormula(String(value));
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
