"use client";

import { Info } from "lucide-react";
import { SegmentedControl } from "@/components/ui/radio";
import {
  PAYROLL_CHOICE_LABEL, PAYROLL_OPTIONS, SERIES_OWNER_DECIDES_NOTE, STUDENTS_CHOICE_LABEL, studentsOptions,
  type NewLessonsBlock, type PayrollChoice, type SeriesChoice, type StudentsChoice,
} from "@/lib/series-decisions";

export interface NewLessonsRow { day: number; block: NewLessonsBlock }

/** The ONE headline of the block: the first ready `headline` of the server (it is the same at every weekday); none while an older server sends none - nothing is composed here. */
function headlineOf(rows: readonly NewLessonsRow[]): string | null {
  return rows.map((row) => row.block.headline).find((line) => !!line) ?? null;
}

/** The label of the tile «Платно»: the server's `paidLabel` when every weekday says the same one (the tile is ONE for all of them), else the plain word. */
function paidLabelOf(rows: readonly NewLessonsRow[]): string | null {
  const labels = new Set(rows.filter((row) => row.block.canDecide).map((row) => row.block.paidLabel));
  return labels.size === 1 ? [...labels][0] : null;
}

/**
 * LEDGER-FREEZE В (Э1, кадры A1 / A1b), pack 6 (T1): the new weekly lesson falls into a month that is already issued to some students.  ONE block for the window: ONE headline of the server, under it a line `dayLine` per weekday
 * (the dates and the number of students, the server's words), ONE pair of tiles (the same choice for every day) - two rows of the same `SegmentedControl` (the same height, the same top edge, LESSONS 235).  The tile «Платно»
 * carries the label of the server; the preselected values are the safe ones (free, do not include).  The calculation stands right under the row «Ученикам» and only under «Платно»: `calcText` for ONE weekday, a line `calcTextDay`
 * (with the weekday in front) per weekday for several.  A role without the money right sees ONE quiet line.  Every word is the server's (143): the screen composes nothing.
 */
export function NewLessonsFields({ rows, choice, onChoice, disabled = false, idPrefix = "new-lessons" }: {
  rows: readonly NewLessonsRow[];
  choice: SeriesChoice;
  onChoice: (next: SeriesChoice) => void;
  disabled?: boolean;
  idPrefix?: string;
}) {
  if (rows.length === 0) return null;
  const canDecide = rows.some((row) => row.block.canDecide);
  if (!canDecide) {
    // кадр A3: a role without the money right sees ONE quiet line in the style of «Ученикам дополнительный урок бесплатен» - no headline, no tiles, no sums
    return (
      <p data-testid="new-lessons-note" className="flex items-start gap-1.5 text-xs leading-4 text-slate-500">
        <Info className="mt-0.5 h-3 w-3 shrink-0" aria-hidden /> <span>{SERIES_OWNER_DECIDES_NOTE}</span>
      </p>
    );
  }
  const headline = headlineOf(rows);
  const dayLines = rows.map((row) => ({ day: row.day, line: row.block.dayLine })).filter((item): item is { day: number; line: string } => !!item.line);
  // «Платно»: one weekday - `calcText`; several - a line `calcTextDay` of each (the weekday in front); an older server without `calcTextDay` - its `calcText`
  const several = rows.length > 1;
  const calc = choice.students === "paid"
    ? rows.map((row) => ({ day: row.day, line: row.block.canDecide ? (several ? row.block.calcTextDay ?? row.block.calcText : row.block.calcText) : null })).filter((item): item is { day: number; line: string } => !!item.line)
    : [];
  return (
    <section data-testid="new-lessons" aria-label="Новые уроки в идущем месяце" className="space-y-3 border-t border-slate-100 pt-4">
      {(headline || dayLines.length > 0) && (
        <div data-testid="new-lessons-head" className="space-y-1 text-sm text-slate-900 [overflow-wrap:anywhere]">
          {headline && <p className="font-semibold" data-testid="new-lessons-headline">{headline}</p>}
          {dayLines.length > 0 && (
            <ul className="space-y-0.5 text-xs text-slate-600" data-testid="new-lessons-days">
              {dayLines.map((item) => <li key={item.day} data-testid="new-lessons-row">{item.line}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="space-y-2.5">
        <div>
          <p id={`${idPrefix}-students-label`} className="mb-1 text-xs font-semibold text-slate-600">{STUDENTS_CHOICE_LABEL}</p>
          <SegmentedControl<StudentsChoice> ariaLabelledBy={`${idPrefix}-students-label`} testId="new-lessons-students" value={choice.students} options={studentsOptions(paidLabelOf(rows))} disabled={disabled} onChange={(students) => onChoice({ ...choice, students })} />
          {calc.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 text-xs text-slate-600" data-testid="new-lessons-calc">
              {calc.map((item) => <li key={item.day} className="[overflow-wrap:anywhere]">{item.line}</li>)}
            </ul>
          )}
        </div>
        <div>
          <p id={`${idPrefix}-payroll-label`} className="mb-1 text-xs font-semibold text-slate-600">{PAYROLL_CHOICE_LABEL}</p>
          <SegmentedControl<PayrollChoice> ariaLabelledBy={`${idPrefix}-payroll-label`} testId="new-lessons-payroll" value={choice.payroll} options={PAYROLL_OPTIONS} disabled={disabled} onChange={(payroll) => onChoice({ ...choice, payroll })} />
        </div>
      </div>
    </section>
  );
}
