"use client";

import { useState } from "react";
import { AlertCircle } from "lucide-react";
import { orgApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/radio";
import { isMoneyRightRefusal, oneOffRefusalText, type OneOffDecisionItem } from "@/lib/one-off";
import { pluralRu } from "@/lib/plural";
import { formatDayMonthRu } from "@/lib/business-time";
import { periodClosedOf, type PeriodClosedInfo } from "@/lib/closed-period";
import { ClosedMonthNotice } from "@/components/money/closed-month-notice";
import { PAYROLL_CHOICE_LABEL, PAYROLL_OPTIONS, STUDENTS_CHOICE_LABEL, studentsOptions, type PayrollChoice, type StudentsChoice } from "@/lib/series-decisions";

/** «5А · новые уроки по расписанию: ср 18.11, ср 25.11 · 15:00–16:00» - the group, the dates in the words of the server, the time of the slot (no sums here). */
export function seriesLine(item: OneOffDecisionItem): string {
  const when = item.startTime && item.endTime ? ` · ${item.startTime}–${item.endTime}` : "";
  return `${item.groupName} · новые уроки по расписанию${item.datesText ? `: ${item.datesText}` : ""}${when}`;
}

const studentsWord = (count: number): string => `${count} ${pluralRu(count, "ученик", "ученика", "учеников")}`;

/**
 * LEDGER-FREEZE В (Э2): the card of a NEW weekly lesson that waits for the owner («Замены → Дополнительные уроки ждут решения»).  Two rows of tiles, NO preselection (the owner decides, the teacher / administrator only added it);
 * «Решить» is off until both are chosen.  What is decided already stands chosen and cannot be changed here (the server refuses it in its words).  «Платно» is off when the server says `canMakePaid: false` (the first
 * lesson began).  The line of the calculation is the server's (`calcText`, «если решить сейчас»: past lessons are free - it is in the line); after the decision the toast says the outcome from the ANSWER of the server.
 * The decision does not carry `confirmDebts` and shows no block `issued` (the check of the money handed out is not on this decision).  The refusal of the server stands on the card in its words, amber.
 */
export function SeriesDecisionRow({ item, canDecide, onDecided, onRightLost, showToast }: {
  item: OneOffDecisionItem;
  canDecide: boolean;
  /** The decision was taken (or somebody did it first): the page reads the list and the counters again. */
  onDecided: (lessonId: string) => void;
  onRightLost: () => void;
  showToast: (text: string, type: "success" | "error" | "warning", details?: string[]) => void;
}) {
  const studentsDone = item.studentsDecision === "free" || item.studentsDecision === "paid" ? item.studentsDecision : null;
  const payrollDone = item.payrollDecision === "include" || item.payrollDecision === "none" ? item.payrollDecision : null;
  const [students, setStudents] = useState<StudentsChoice | null>(null);
  const [payroll, setPayroll] = useState<PayrollChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  /** ALGO-70: the decision touches a closed month of a teacher (409 `PERIOD_CLOSED`): one plate with the words of the server. */
  const [closed, setClosed] = useState<PeriodClosedInfo | null>(null);
  const shownStudents = studentsDone ?? students;
  const shownPayroll = payrollDone ?? payroll;
  const ready = shownStudents !== null && shownPayroll !== null;
  const noPaid = item.canMakePaid === false && studentsDone !== "paid";
  const people = item.studentsTotal > 0 ? `в идущих месяцах: ${studentsWord(item.studentsTotal)}` : "";
  const added = item.addedAt ? formatDayMonthRu(item.addedAt.slice(0, 10)) : "";
  const author = item.createdBy?.name ? `Автор: ${item.createdBy.name}` : "";

  const submit = async () => {
    if (busy || !ready) return;
    setBusy(true);
    setProblem(null);
    setClosed(null);
    try {
      const answer = await orgApi.decideSeries(item.groupId, item.lessonId, { students: studentsDone ? null : students, payroll: payrollDone ? null : payroll });
      showToast(answer.text?.trim() ? `Решено: ${answer.text.trim()}` : "Решение принято", "success", answer.calcText ? [answer.calcText] : undefined);
      onDecided(item.lessonId);
    } catch (failure) {
      if (isMoneyRightRefusal(failure)) { onRightLost(); showToast(oneOffRefusalText(failure, "Решить по новым урокам могут владелец и администратор с доступом к деньгам"), "warning"); }
      else if (periodClosedOf(failure)) setClosed(periodClosedOf(failure));
      else setProblem(oneOffRefusalText(failure, "Не удалось сохранить решение. Данные не изменены — повторите попытку."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li data-testid="series-decision-row" className="space-y-2.5 px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900 [overflow-wrap:anywhere]" data-testid="series-decision-title">{seriesLine(item)}</p>
        <p className="mt-0.5 text-xs text-slate-600">{[author, added, people].filter(Boolean).join(" · ")}</p>
      </div>
      {canDecide && (
        <div className="space-y-3" data-testid="series-decision-choices">
          <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p id={`series-students-${item.lessonId}`} className="mb-1 text-xs font-semibold text-slate-600">{STUDENTS_CHOICE_LABEL}</p>
            <SegmentedControl<StudentsChoice>
              ariaLabelledBy={`series-students-${item.lessonId}`} testId="series-decision-students" value={shownStudents} disabled={busy || studentsDone !== null}
              options={studentsOptions(item.paidLabel).map((option) => ({ ...option, disabled: option.value === "paid" && noPaid }))} onChange={(next) => { setClosed(null); setStudents(next); }}
            />
            {shownStudents === "paid" && item.calcText && <p className="mt-1.5 text-xs text-slate-600 [overflow-wrap:anywhere]" data-testid="series-decision-calc">{item.calcText}</p>}
          </div>
          <div>
            <p id={`series-payroll-${item.lessonId}`} className="mb-1 text-xs font-semibold text-slate-600">{PAYROLL_CHOICE_LABEL}</p>
            <SegmentedControl<PayrollChoice>
              ariaLabelledBy={`series-payroll-${item.lessonId}`} testId="series-decision-payroll" value={shownPayroll} disabled={busy || payrollDone !== null}
              options={PAYROLL_OPTIONS} onChange={(next) => { setClosed(null); setPayroll(next); }}
            />
          </div>
          </div>
          <Button type="button" variant="primary" size="md" disabled={!ready} loading={busy} onClick={() => void submit()} data-testid="series-decision-submit" aria-label={`Решить: ${item.groupName}`} className="w-full sm:w-auto">Решить</Button>
        </div>
      )}
      {closed && <ClosedMonthNotice message={closed.message} canReopen={closed.canReopen === true} sheetId={closed.sheetId ?? null} />}
      {problem && (
        <p role="alert" data-testid="series-decision-error" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs font-semibold text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> <span>{problem}</span>
        </p>
      )}
    </li>
  );
}
