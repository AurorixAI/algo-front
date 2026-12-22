"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { HelpHint } from "@/components/ui/help-hint";
import { DotLine } from "@/components/ui/dot-line";
import { orgApi } from "@/lib/api";
import { formatBusinessDate, formatDateRu, shiftMonthKey } from "@/lib/business-time";
import { formatDateTimeRu } from "@/lib/attendance-excuses";
import { monthTitle } from "@/lib/payroll";
import { movedByOf } from "@/lib/money-effects";
import {
  DECIDED_EMPTY_TEXT, DECIDED_HINT, DECIDED_LOAD_ERROR_TEXT, DECIDED_MONTH_CLOSED_TEXT, DECIDED_TITLE, UNDO_DECISION_BUTTON, undoToastText,
  decidedByLine, decidedMoneyText, decisionLessonLine, decisionWhoLine, type DecidedOneOffItem,
} from "@/lib/one-off";
import { UndoDecisionDialog, type UndoDecisionTarget } from "@/components/groups/undo-decision-dialog";
import { PeriodClosedNotice } from "@/components/money/period-closed-notice";
import { Button } from "@/components/ui/button";

/**
 * R3 #28 (the money right): «Решённые дополнительные уроки» of a month on the tab «Решённые» of «Замены» - what was decided (paid to the teacher or not), who decided and when.
 * «Отменить решение» is there while the month of the teacher is open (`canUndo`); for a closed month the row says so and offers «Переоткрыть месяц» - the undo follows.
 */
export function DecidedOneOffsBlock({ showToast, onChanged }: { showToast: (text: string, type: "success" | "error" | "warning", details?: string[]) => void; onChanged?: () => void }) {
  const [month, setMonth] = useState(() => formatBusinessDate().slice(0, 7));
  const [items, setItems] = useState<DecidedOneOffItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [undo, setUndo] = useState<UndoDecisionTarget | null>(null);
  /** LESSON-RULES Э6: under «История» the block is ONE folded line (as «Решает владелец»); it opens on a tap, the month is switched inside. */
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const sequence = useRef(0);

  const load = useCallback(async (silent = false) => {
    const mine = ++sequence.current;
    if (!silent) setLoading(true);
    try {
      const data = await orgApi.getDecidedOneOffs(month);
      if (mine !== sequence.current) return;
      setItems(data.items);
      setTotal(data.total);
      setError(null);
    } catch {
      if (mine !== sequence.current) return;
      if (!silent) { setItems([]); setError(DECIDED_LOAD_ERROR_TEXT); }
    } finally {
      if (mine === sequence.current) { setLoading(false); setReady(true); }
    }
  }, [month]);
  useEffect(() => { void load(); return () => { sequence.current += 1; }; }, [load]);

  const thisMonth = formatBusinessDate().slice(0, 7);
  // nothing decided this month and nothing wrong: the block is not shown (a month browsed inside the open block keeps it, so is the way back)
  if (!ready || (!error && total === 0 && month === thisMonth && !open)) return null;
  return (
    <section aria-label={DECIDED_TITLE} data-testid="decided-one-offs" className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
      <button type="button" data-testid="decided-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)} className="flex min-h-10 w-full items-center gap-2 bg-slate-50 px-4 py-2.5 text-left text-sm font-semibold text-slate-700">
        <ChevronRight className={`h-4 w-4 shrink-0 text-slate-500 transition-transform ${open ? "rotate-90" : ""}`} aria-hidden />
        <span data-testid="decided-title">{DECIDED_TITLE}{!loading && !error ? ` · ${total}` : ""}</span>
      </button>
      {open && (
      <>
      <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y border-slate-100 px-4 py-2.5">
        <div className="flex min-w-0 items-center"><HelpHint text={DECIDED_HINT} testId="decided-hint" /></div>
        <div className="flex items-center gap-1" role="group" aria-label="Месяц">
          <Button type="button" aria-label="Предыдущий месяц" data-testid="decided-prev" onClick={() => setMonth((value) => shiftMonthKey(value, -1))} variant="secondary" size="md" className="w-10 shrink-0 px-0 sm:w-8"><ChevronLeft className="h-4 w-4" aria-hidden /></Button>
          <span data-testid="decided-month" className="min-w-[8.5rem] text-center text-sm font-semibold text-slate-800">{monthTitle(month)}</span>
          <Button type="button" aria-label="Следующий месяц" data-testid="decided-next" disabled={month >= thisMonth} onClick={() => setMonth((value) => shiftMonthKey(value, 1))} variant="secondary" size="md" className="w-10 shrink-0 px-0 sm:w-8"><ChevronRight className="h-4 w-4" aria-hidden /></Button>
        </div>
      </header>
      {loading ? (
        <div className="flex items-center gap-2 px-4 py-3 text-xs text-slate-500" data-testid="decided-loading"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Загружаем…</div>
      ) : error ? (
        <div role="alert" data-testid="decided-error" className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1">{error}</span>
          <Button type="button" onClick={() => void load()} variant="secondary" size="sm" className="border-danger-200 text-danger-700 hover:bg-danger-50">Повторить</Button>
        </div>
      ) : items.length === 0 ? (
        <p className="px-4 py-3 text-sm text-slate-500" data-testid="decided-empty">{DECIDED_EMPTY_TEXT}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => <DecidedRow key={item.lessonId + item.lessonDate} item={item} onUndo={setUndo} onReopened={() => void load(true)} />)}
        </ul>
      )}
      </>
      )}
      <UndoDecisionDialog
        target={undo}
        onClose={() => setUndo(null)}
        onDone={(result, done) => { setUndo(null); showToast(undoToastText(done.money, done.teacherName, movedByOf(result)), "success"); void load(true); onChanged?.(); }}
      />
    </section>
  );
}

/** One decided additional lesson: what was decided, by whom and when; «Отменить решение» while the month is open, else the way to reopen it. */
export function DecidedRow({ item, onUndo, onReopened }: { item: DecidedOneOffItem; onUndo: (target: UndoDecisionTarget) => void; onReopened: () => void }) {
  return (
    <li data-testid="decided-row" className="flex flex-col gap-2 px-4 py-3 md:flex-row md:items-start md:justify-between md:gap-4">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-slate-900"><DotLine text={decisionLessonLine(item)} /></p>
        <p className="mt-0.5 text-xs text-slate-600">{decisionWhoLine(item)}</p>
        <p className="mt-0.5 text-xs text-slate-500" data-testid="decided-by">
          <span className={`font-semibold ${item.money === "paid" ? "text-emerald-700" : "text-slate-700"}`}>{decidedMoneyText(item.money)}</span>
          {decidedByLine(item, formatDateTimeRu) ? ` · ${decidedByLine(item, formatDateTimeRu)}` : ""}
        </p>
      </div>
      <div className="shrink-0 md:max-w-[18rem] md:text-right">
        {item.canUndo ? (
          <Button
            type="button"
            data-testid="decided-undo"
            onClick={() => onUndo({ lessonId: item.lessonId, lessonDate: item.lessonDate, money: item.money, teacherName: item.teacher?.name ?? null })}
            aria-label={`${UNDO_DECISION_BUTTON}: ${item.groupName}, ${formatDateRu(item.lessonDate)}`}
            variant="secondary" size="md" className="w-full md:w-auto"
          >
            {UNDO_DECISION_BUTTON}
          </Button>
        ) : (
          <PeriodClosedNotice
            info={{ month: item.lessonDate.slice(0, 7), teacherId: item.teacher?.id ?? null, teacherName: item.teacher?.name ?? null, closedOn: null, message: DECIDED_MONTH_CLOSED_TEXT }}
            purpose="decision"
            onReopened={onReopened}
          />
        )}
      </div>
    </li>
  );
}
