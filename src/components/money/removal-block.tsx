"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { IssuedDebtBlock } from "@/components/money/issued-debt-block";
import type { IssuedBlock } from "@/lib/issued-debt";
import { REMOVAL_TOTAL_LABEL, removalSummary, type Removal } from "@/lib/kind-removal";
import { formatMoney } from "@/lib/money-format";

/** From 768 px the rows of up to this many students are shown at once; a phone (and a longer list) folds them under «Показать учеников». */
export const REMOVAL_ROWS_OPEN_MAX = 3;
const WIDE = "(min-width: 768px)";

const openAtStart = (rows: number): boolean => rows <= REMOVAL_ROWS_OPEN_MAX && typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(WIDE).matches;

/**
 * DAYOFF-2А ЭФ4-ЭФ6 (maket К19 / К20 / К25): what a window TAKES AWAY from the students, in ONE order on every width: the line of the total («Ученикам снимем перерасчёт: 150 000 сум · 3 ученика»), then what of it
 * was already handed out (the amber block: the debt is the person's decision, so it stands where the eye is), then the students (the rows by the server's order; on a phone folded).  No frame of its own: the
 * window around it (the chosen kind, the block «Что изменится») is the only frame.  The words and the numbers are the server's.
 */
export function RemovalBlock({ removal, issued = null, issuedMessage = null, testId = "removal" }: { removal: Removal; issued?: IssuedBlock | null; /** The sentence of the server after a 409 «список изменился»: inside the block of the debt. */ issuedMessage?: string | null; testId?: string }) {
  const summary = removalSummary(removal);
  const [open, setOpen] = useState(() => openAtStart(removal.rows.length));
  return (
    <div data-testid={testId} className="space-y-2.5 text-sm text-slate-900">
      <p data-testid="removal-summary" className="[overflow-wrap:anywhere]">
        <span className="font-semibold">{summary.title}</span>{" "}
        <span className="whitespace-nowrap font-semibold tabular-nums">{summary.total}</span>
        <span className="whitespace-nowrap text-slate-600"> · {summary.students}</span>
      </p>
      {issued && <IssuedDebtBlock block={issued} changedMessage={issuedMessage} />}
      <div>
        <button type="button" onClick={() => setOpen((previous) => !previous)} aria-expanded={open} data-testid="removal-toggle" className="inline-flex min-h-[32px] items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900">
          <ChevronRight aria-hidden="true" className={`h-3.5 w-3.5 transition-transform ${open ? "rotate-90" : ""}`} />
          {open ? "Скрыть учеников" : `Показать учеников · ${removal.rows.length}`}
        </button>
        {open && (
          <ul className="mt-1 divide-y divide-slate-200 text-sm text-slate-800" data-testid="removal-rows">
            {removal.rows.map((row) => (
              <li key={row.studentId || row.name} data-testid="removal-row" className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-1.5 tabular-nums">
                <span className="min-w-0 [overflow-wrap:anywhere]">{row.name}</span>
                <span className="shrink-0 whitespace-nowrap text-right">{formatMoney(row.amount)}</span>
              </li>
            ))}
            {removal.rows.length > 1 && (
              <li data-testid="removal-total" className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-1.5 font-semibold tabular-nums">
                <span>{REMOVAL_TOTAL_LABEL}</span>
                <span className="shrink-0 whitespace-nowrap text-right">{formatMoney(removal.total)}</span>
              </li>
            )}
          </ul>
        )}
      </div>
    </div>
  );
}
