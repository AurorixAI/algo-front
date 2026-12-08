"use client";

import { SegmentedControl } from "@/components/ui/radio";
import { dayShort } from "@/lib/lesson-slot-form";
import {
  PAYROLL_CHOICE_LABEL, PAYROLL_OPTIONS, SERIES_OWNER_DECIDES_NOTE, STUDENTS_CHOICE_LABEL, STUDENTS_OPTIONS,
  type NewLessonsBlock, type PayrollChoice, type SeriesChoice, type StudentsChoice,
} from "@/lib/series-decisions";

export interface NewLessonsRow { day: number; block: NewLessonsBlock }

/** The title of a row: the ready headline of the server; while it does not send one - the static words and the server's dates (no sums are made here). */
function titleOf(block: NewLessonsBlock): string {
  return block.headline ?? `Попадают в идущий месяц учеников: ${block.datesText}`.trim();
}

/**
 * LEDGER-FREEZE В (Э1): «Попадают в идущий месяц учеников …» - the new weekly lesson falls into a month that is already running for some students.  ONE block for the window, a row per weekday (the words of the server of THAT slot: the
 * screen adds up nothing), ONE pair of tiles (the same choice for every day) - two rows of the same `SegmentedControl` (the same height, the same top edge, LESSONS 235).  The preselected values are the safe ones (the server's
 * `…Default`: free, do not include) - the person can save with no extra press.  The sub-line of the calculation stands only under «Платно».  A role without the money right sees ONE quiet line and no tiles.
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
  const several = rows.length > 1;
  const calc = choice.students === "paid" ? rows.filter((row) => row.block.canDecide && row.block.calcText) : [];
  return (
    <section data-testid="new-lessons" aria-label="Новые уроки в идущем месяце" className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
      <ul className="space-y-1.5">
        {rows.map((row) => (
          <li key={row.day} data-testid="new-lessons-row" className="text-sm text-slate-900 [overflow-wrap:anywhere]">
            <p className="font-medium">{several ? `${dayShort(row.day)} — ${titleOf(row.block)}` : titleOf(row.block)}</p>
            {row.block.headline && row.block.sameDates !== false && row.block.datesText && <p className="text-xs text-slate-600" data-testid="new-lessons-dates">{row.block.datesText}</p>}
          </li>
        ))}
      </ul>
      {canDecide ? (
        <div className="space-y-2.5">
          <div>
            <p id={`${idPrefix}-students-label`} className="mb-1 text-xs font-semibold text-slate-600">{STUDENTS_CHOICE_LABEL}</p>
            <SegmentedControl<StudentsChoice> ariaLabelledBy={`${idPrefix}-students-label`} testId="new-lessons-students" value={choice.students} options={STUDENTS_OPTIONS} disabled={disabled} onChange={(students) => onChoice({ ...choice, students })} />
          </div>
          <div>
            <p id={`${idPrefix}-payroll-label`} className="mb-1 text-xs font-semibold text-slate-600">{PAYROLL_CHOICE_LABEL}</p>
            <SegmentedControl<PayrollChoice> ariaLabelledBy={`${idPrefix}-payroll-label`} testId="new-lessons-payroll" value={choice.payroll} options={PAYROLL_OPTIONS} disabled={disabled} onChange={(payroll) => onChoice({ ...choice, payroll })} />
          </div>
          {calc.length > 0 && (
            <ul className="space-y-0.5 text-xs text-slate-600" data-testid="new-lessons-calc">
              {calc.map((row) => <li key={row.day} className="[overflow-wrap:anywhere]">{several ? `${dayShort(row.day)} — ` : ""}{row.block.calcText}</li>)}
            </ul>
          )}
        </div>
      ) : (
        <p className="text-xs text-slate-600" data-testid="new-lessons-note">{SERIES_OWNER_DECIDES_NOTE}</p>
      )}
    </section>
  );
}
