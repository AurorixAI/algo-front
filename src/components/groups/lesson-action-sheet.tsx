"use client";

import { IssuedDebtSection } from "@/components/money/issued-debt-block";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { Ban, CalendarClock, ClipboardCheck, ExternalLink, Loader2, Pencil, RefreshCw, RotateCcw, UserRoundCheck, X } from "lucide-react";
import { orgApi, substitutionsApi, type Lesson } from "@/lib/api";
import { formatBusinessDate } from "@/lib/business-time";
import { ExamBindingNote } from "./exam-binding-note";
import { Modal } from "@/components/ui/modal";
import { LessonChips } from "@/components/substitutions/lesson-chips";
import { opsErrorCode, warningTexts } from "@/lib/ops-errors";
import { roomForSave } from "@/lib/schedule-slots";
import {
  SCHEDULE_ACTION_LABEL,
  lessonHasStarted,
  examCancelState,
  examMoveState,
  isLessonChanged,
  lessonMoveCheckLines,
  lessonMoveErrorText,
  moveConfirmDisabled,
  normalizeTime,
  type ScheduleCardAction,
} from "@/lib/schedule-card-actions";
import { CANCEL_CONSEQUENCES, substitutionErrorText, type LessonMark } from "@/lib/substitutions";
import { RETURN_REFUSED_WHY, returnDoneText, returnLessonSubtitle, returnReviewDoneText } from "@/lib/lesson-return";
import { EFFECTS_LOADING_TEXT, movedByOf, toastWithEffects } from "@/lib/money-effects";
import { LessonReturnDialog, ReturnToReviewDialog } from "./lesson-return-dialogs";
import { FIELD, LABEL } from "./sheet-field";
import { RestoreSheetBody, restoreBlockSpeaks, useRestorePreview } from "./restore-consequences";
import { effectsAllowConfirm, isFinalRefusal } from "@/lib/money-preview";
import { UndoDecisionDialog } from "./undo-decision-dialog";
import { undoToastText } from "@/lib/one-off";
import type { ExamBinding, MoveCheckOut } from "@/lib/substitution-types";
import { CHANGE_KIND_BUTTON, CHANGE_KIND_LABEL, canChangeKind, cancellationKindBody, type CancellationKind } from "@/lib/payf";
import { FRESH_DRAFT, sheetReducer, type SheetMode } from "@/lib/cancel-sheet";
import { useMoneyRight } from "@/lib/use-money-right";
import { SheetDayOffNote } from "./sheet-day-off-note";
import { useMoneyPreview } from "@/lib/use-money-preview";
import { DRY_RUN_REASON } from "@/lib/dry-run";
import { MoneyEffectsBlock } from "@/components/money/money-effects-block";
import { conflictBlockOf, confirmDebtsBody, issuedOfAnswer, issuedUnreadableOfAnswer, labelWithDebt, type IssuedBlock } from "@/lib/issued-debt";
import { centreTextOf, kindChangeView, namesSums } from "@/lib/kind-removal";
import { CancelConsequence } from "@/components/money/cancel-consequence-line";
import { reasonProblemFor } from "@/lib/reason-rules";
import { ChangeKindForm } from "./change-kind-form";
import { CancellationKindField } from "@/components/attendance/cancellation-kind-field";
import { SheetWaitingNotice } from "@/components/groups/sheet-waiting-notice";
import { waitingDecidedToast } from "@/lib/lesson-rules";
import { DateInput } from "@/components/ui/date-input";
import { END_BEFORE_START_TEXT } from "@/lib/lesson-slot-form";
import { TimeInput } from "@/components/ui/time-input";
import { ModalActions } from "@/components/ui/modal-actions";
import { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";

const NO_NOTES: string[] = [];
const NO_MARKS: LessonMark[] = [];

/**
 * The sheet of one lesson of the group's week schedule (owner / administrator).  The card is information only; this is where the
 * actions by situation live: a future lesson - «Назначить замену» / «Перенести урок» / «Отменить урок»; a past one nobody marked -
 * «Отметить посещаемость» / «Назначить того, кто провёл»; a held one - «Открыть в журнале».  A phone gets the same as a card at the
 * bottom of the screen (the dialog of the project).  The assignment itself is the dialog of LOGIC-B (`LessonTeacherDialog`).
 *
 * P1.1: the teacher moves HIS lesson with the same form (`moveOnly`: the sheet holds nothing but the move; see `TeacherMoveControl`).
 *
 * #124: «Перенести урок» moves the lesson to ANY date (`lesson-move`, with a live check of the new time); «Отменить урок» first asks
 * the server what the exam bound to the lesson means (`lesson-exam-binding`).
 */
export function LessonActionSheet({
  lesson, groupId, title, groupName = null, subtitle, badge = null, teacherLine, notes = NO_NOTES, marks = NO_MARKS, actions, beforeStudentsText = null, assignLabel = "", markLock = null, assignLock = null, requestHref, moveOnly = false, aboveLessonPanel = false, cancellationKind = null, dayOffName = null, onClose, onAssign, onJournal, onEditSeries, onEndSeries, seriesPending = null, seriesError = null, onChanged, onRefresh, onReload,
}: {
  lesson: Lesson | null;
  groupId: string;
  /** The topic of the lesson, else the group. */
  title: string;
  /** FRONT-TAILS-2 FIX2: the NAME of the group - the windows of a return say it under their title (the title above may be the topic of the lesson); absent: the title. */
  groupName?: string | null;
  /** «сб, 24 октября · 10:00–11:00» (+ the room when it is set); the state of the lesson is the badge. */
  subtitle: string;
  /** W1 lead note: the state («Отменён», «Запланирован») as a badge beside the line, not a word inside it. */
  badge?: { label: string; className: string } | null;
  /** «Ведёт: Коллега У. — замена за Основной У.» */
  teacherLine: string | null;
  /** Where a moved lesson went, the reason of a move / a cancellation in full. */
  notes?: string[];
  marks?: LessonMark[];
  actions: ScheduleCardAction[];
  /** ALGO-95: the sentence of the server for a lesson that went before the students were added («Отмечать не нужно…»); the sheet says it instead of «С этим уроком ничего сделать нельзя». */
  beforeStudentsText?: string | null;
  assignLabel?: string;
  /** G3M Ф3: why «Отметить посещаемость» is off (an administrator without the money right); null/absent - open. */
  markLock?: string | null;
  /** К3: the reason «Назначить того, кто провёл» is off (a lesson that has ended, no money right); the item stays, as in the journal. */
  assignLock?: string | null;
  requestHref?: (requestId: string) => string;
  /** P1.1, the teacher's own move: the sheet opens straight on the form of the move and «Назад» closes it. */
  moveOnly?: boolean;
  /** The sheet opens over the teacher's lesson panel. */
  aboveLessonPanel?: boolean;
  /** PAY-F: the kind of the cancellation of this lesson as the journal sends it (`centre` | `holiday` | `day_off`; none = an old cancellation or a move). */
  cancellationKind?: string | null;
  /** DAYOFF-2А С7: the reason of the LIVE day off that cancelled this lesson (`cancellationDayOffs` of the journal); the sheet says «Отменён выходным «…»». */
  dayOffName?: string | null;
  onClose: () => void;
  onAssign?: () => void;
  onJournal?: () => void;
  /** «Изменить постоянный урок» / «Прекратить урок»: the weekly lesson of this one (the page opens its dialogs). */
  onEditSeries?: () => void;
  onEndSeries?: () => void;
  /** The weekly lesson of the sheet is being read (a button shows it) / could not be read (the sheet says it and stays open). */
  seriesPending?: "edit" | "end" | null;
  seriesError?: string | null;
  /** After a move, a cancellation or a return was saved: the toast text and the notes of the server (`warnings`) to show under it - nothing is lost silently. */
  onChanged: (text: string, notes?: string[]) => void;
  /** «Урок уже изменили — обновите»: the schedule is read again and the sheet closes. */
  onRefresh?: () => void;
  /** R3 K2: somebody changed the lesson while a window over the sheet was open (409 `ATTENDANCE_CONFLICT` of «Вернуть урок»): the schedule behind is read again, the sheet and its window stay. */
  onReload?: () => void;
}) {
  // the step, the reason and the kind in ONE reducer: every step starts clean (`lib/cancel-sheet.ts`, tested)
  const [draft, dispatch] = useReducer(sheetReducer, FRESH_DRAFT);
  const { mode, reason, kind } = draft;
  const setMode = (next: SheetMode) => dispatch({ type: "mode", mode: next });
  const setReason = (next: string) => dispatch({ type: "reason", reason: next });
  const setKind = (next: CancellationKind) => { setDebtsFresh(null); dispatch({ type: "kind", kind: next }); };
  // the money right decides both: to choose the kind of a cancellation (Г-16: «Праздник, выходной» changes the students' recalculation) and to CHANGE it afterwards (Money-1 A4, I-6)
  const moneyRight = useMoneyRight();
  const changeKind = canChangeKind(moneyRight, cancellationKind) ? cancellationKind : null;
  const [newDate, setNewDate] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [room, setRoom] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);           // a second press in the same tick sees the state of the first one (rule 27)
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  /** Money-1 A2: the window of «Вернуть урок» (a held lesson) / «Вернуть на отметку» (a lesson that had begun) over the sheet. */
  const [returning, setReturning] = useState<"held" | "review" | "undo" | null>(null);
  // the answer of the live check, tagged with the date and time it was asked for: an answer for other values is no answer
  const [result, setResult] = useState<{ key: string; out: MoveCheckOut | null; error: { text: string; stale: boolean } | null } | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkNonce, setCheckNonce] = useState(0);
  const [binding, setBinding] = useState<ExamBinding | null>(null);
  const today = useMemo(() => formatBusinessDate(), []);
  const checkToken = useRef(0);
  // R3 K2: «Вернуть урок» of a cancelled lesson shows whose deduction goes away and what it does to the sheets BEFORE the button (the dry run of the same request)
  const restorePreview = useRestorePreview(mode === "restore" && lesson ? { groupId, lessonId: lesson.id, lessonDate: lesson.date } : null);
  const restoreWaits = mode === "restore" && !effectsAllowConfirm(restorePreview.preview);
  // DAYOFF-2А: the dry run of «Изменить причину» to a holiday (what is taken from whom, what of it was handed out) and the FRESH block of a 409 «список долгов изменился»
  // FRONT-TAILS-2 Г1: BOTH directions ask the same dry run (the OTHER kind of the current one): «по вине центра» → «праздник» (what is taken away) and «праздник» → «по вине центра» (`centre_text`: what is credited)
  const askKind = mode === "kind" && lesson !== null && changeKind !== null && kind !== changeKind;
  const kindPreview = useMoneyPreview(askKind && lesson ? `${groupId}|${lesson.id}|${lesson.date}|kind|${kind}` : null, (signal) => {
    if (!lesson || !changeKind) return Promise.reject(new Error("no lesson"));
    return orgApi.changeCancellationKind(groupId, { lessonDate: lesson.date, lessonId: lesson.id, cancellationKind: kind, reason: DRY_RUN_REASON, expectedKind: changeKind }, { dryRun: true, signal });
  });
  const [debtsFresh, setDebtsFresh] = useState<{ block: IssuedBlock; message: string } | null>(null);
  const previewAnswer = mode === "kind" ? (askKind && kindPreview.preview.status === "ready" ? kindPreview.preview.answer : null) : mode === "restore" && restorePreview.preview.status === "ready" ? restorePreview.preview.answer : null;
  const kindView = mode === "kind" && askKind ? kindChangeView(previewAnswer) : null;
  const issued: IssuedBlock | null = mode === "kind" ? (debtsFresh?.block ?? kindView?.issued ?? null) : mode === "restore" ? (debtsFresh?.block ?? issuedOfAnswer(previewAnswer)) : null;
  const removal = kindView?.removal ?? null;
  // S-Y1: `issued` came but cannot be read: the words stand in the place of the block and the button is off
  const unreadable = (mode === "kind" || mode === "restore") && debtsFresh === null && issuedUnreadableOfAnswer(previewAnswer);
  const kindWaits = askKind && kindPreview.preview.status !== "ready";
  // DAYOFF-2А ЭФ2: a refusal that a repeat cannot change - the sentence of the server and «Закрыть» (it closes the sheet); no field to fill in, no promise
  const refused = (mode === "restore" && isFinalRefusal(restorePreview.preview)) || (mode === "kind" && askKind && isFinalRefusal(kindPreview.preview));
  // DAYOFF-2А Э3: a lesson cancelled by a LIVE day off is given back by the day off itself (a lesson to come: «отмените выходной»; the link is the money right's)
  const byDayOff = cancellationKind === "day_off";
  const dayOffStarted = lesson ? lessonHasStarted({ date: lesson.date, today, startTime: lesson.startTime || lesson.start_time || "" }) : false;

  const lessonStart = lesson ? lesson.startTime || lesson.start_time || "" : "";
  const lessonEnd = lesson?.endTime || "";

  const close = () => { if (busy) return; dispatch({ type: "close" }); setError(null); setStale(false); onClose(); };

  const loadBinding = useCallback(() => {
    if (!lesson) return;
    setBinding(null);
    substitutionsApi.lessonExamBinding(groupId, lesson.id, lesson.date)
      .then((out) => setBinding(out))
      .catch(() => setBinding({ state: "unavailable", canCancel: false, message: "Не удалось проверить экзамены группы. Повторите попытку." }));
  }, [groupId, lesson]);

  const open = (next: SheetMode) => {
    setError(null);
    setStale(false);
    setResult(null);
    setDebtsFresh(null);
    if (next === "reschedule" && lesson) {
      setNewDate(lesson.date);
      setStart(lessonStart);
      setEnd(lessonEnd);
      setRoom(lesson.room || "");
    }
    if (next === "cancel" || next === "reschedule") loadBinding();
    dispatch({ type: "open", mode: next, kind: next === "kind" && changeKind ? (changeKind === "centre" ? "holiday" : "centre") : undefined });      // «Изменить причину»: starts from the OTHER kind
  };

  const lessonKey = lesson ? `${lesson.id}|${lesson.date}` : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- opens once per lesson, not at every render of the parent
  useEffect(() => { if (moveOnly && lessonKey) open("reschedule"); }, [moveOnly, lessonKey]);

  // the live check of the new time, with a pause for typing
  const from = normalizeTime(start);
  const to = normalizeTime(end);
  const validNew = /^\d{4}-\d{2}-\d{2}$/.test(newDate) && newDate >= today && from !== null && to !== null && to > from;
  const sameSlot = Boolean(lesson && newDate === lesson.date && from === lessonStart && to === lessonEnd);
  const checkKey = `${newDate}|${from ?? ""}|${to ?? ""}`;
  useEffect(() => {
    if (mode !== "reschedule" || !lesson || !validNew || sameSlot || !from || !to) { setResult(null); setChecking(false); return undefined; }
    const token = ++checkToken.current;
    const key = `${newDate}|${from}|${to}`;
    setChecking(true);
    setResult(null);
    const timer = window.setTimeout(() => {
      substitutionsApi.lessonMoveCheck(groupId, { lessonId: lesson.id, lessonDate: lesson.date, newDate, startTime: from, endTime: to })
        .then((out) => { if (token === checkToken.current) setResult({ key, out, error: null }); })
        .catch((failure) => {
          if (token !== checkToken.current) return;
          // a refusal with a known code says it in words; any other failure (network, 5xx) is «Не удалось проверить время» + «Повторить»
          const code = opsErrorCode(failure);
          setResult({ key, out: null, error: { text: code ? lessonMoveErrorText(failure, "Не удалось проверить время") : "Не удалось проверить время", stale: isLessonChanged(failure) } });
        })
        .finally(() => { if (token === checkToken.current) setChecking(false); });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [mode, lesson, groupId, newDate, from, to, validNew, sameSlot, checkNonce]);

  const fresh = result && result.key === checkKey ? result : null;
  const check = fresh?.out ?? null;
  const checkError = fresh?.error ?? null;
  // «asked, no answer yet» includes the moment between a keystroke and the effect that starts the request
  const pending = checking || (validNew && !sameSlot && fresh === null);

  const trimmed = reason.trim();
  const reasonProblem = reasonProblemFor("cancel", reason);
  // the exam bound to the lesson matters for a cancellation AND a move (a move releases a draft exam, a live one blocks it)
  const examState = mode === "cancel" ? examCancelState(binding) : mode === "reschedule" ? examMoveState(binding) : examCancelState({ state: "none" });
  const checkLines = check ? lessonMoveCheckLines(check) : null;
  const confirmDisabled = moveConfirmDisabled({ checking: pending, failed: checkError !== null, check });
  const notRunHint = !pending && !check && !checkError ? (sameSlot ? "Выберите другую дату или время" : !validNew ? "Укажите новую дату и время: начало и окончание, конец позже начала" : null) : null;

  const submit = async () => {
    if (!lesson || busy || restoreWaits || kindWaits || unreadable || sending.current) return;
    if (mode === "reschedule") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) { setError("Укажите новую дату урока"); return; }
      if (newDate < today) { setError("Новое время урока уже прошло"); return; }
      if (!from || !to) { setError("Укажите время как 15:00: начало и окончание"); return; }
      if (to <= from) { setError(END_BEFORE_START_TEXT); return; }
      if (sameSlot) { setError("Выберите другую дату или время"); return; }
    }
    if (reasonProblem) { setError(reasonProblem); return; }
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      if (mode === "reschedule" && from && to) {
        const moved = await substitutionsApi.lessonMove(groupId, {
          lessonId: lesson.id, lessonDate: lesson.date, newDate, startTime: from, endTime: to,
          room: roomForSave(room) ?? null, format: lesson.format || "offline", reason: trimmed,
          expectedStartTime: lessonStart || null, expectedEndTime: lessonEnd || null,
        });
        setMode("menu");
        onChanged("Урок перенесён", warningTexts(moved?.result));
      } else if (mode === "kind") {
        await orgApi.changeCancellationKind(groupId, { lessonDate: lesson.date, lessonId: lesson.id, cancellationKind: kind, reason: trimmed, ...(changeKind ? { expectedKind: changeKind } : {}), ...confirmDebtsBody(issued) });
        setMode("menu");
        onChanged("Причина отмены изменена");
      } else if (mode === "restore") {
        const restored = await orgApi.restoreLesson(groupId, { lessonId: lesson.id, lessonDate: lesson.date, reason: trimmed, ...confirmDebtsBody(issued) });
        setMode("menu");
        onChanged("Урок возвращён", warningTexts(restored));      // the note about the exams is under the field of the form already (not repeated as a warning)
      } else {
        const cancelled = await orgApi.saveGroupAttendance(groupId, { lessonDate: lesson.date, lessonId: lesson.id, topic: lesson.topic, status: "cancelled", records: {}, cancellationReason: trimmed, ...cancellationKindBody(kind, moneyRight) });
        setMode("menu");
        onChanged("Урок отменён", warningTexts(cancelled));
      }
      dispatch({ type: "reset" });
    } catch (cause) {
      const changed = (mode === "kind" || mode === "restore") ? conflictBlockOf(cause) : null;
      if (changed) { setDebtsFresh(changed);  return; }           // the list of debts is not what the person read: the window shows the NEW block and the new button, nothing is closed, nothing was written
      setStale(isLessonChanged(cause));
      if (mode === "reschedule") {
        setError(lessonMoveErrorText(cause));
      } else {
        setError(substitutionErrorText(cause, mode === "restore" ? "Не удалось вернуть урок. Данные не изменены." : mode === "kind" ? "Не удалось изменить причину. Данные не изменены." : "Не удалось отменить урок. Данные не изменены."));
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const SMALL_BUTTON = "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50";
  // «Обновить»: the lesson is not what the sheet shows (changed, cancelled, gone, started, its group archived): re-read the schedule, close
  const refreshButton = (
    <button type="button" data-testid="sheet-refresh" onClick={() => { setStale(false); setError(null); setResult(null); setMode("menu"); onRefresh?.(); }} className={SMALL_BUTTON}><RefreshCw className="h-3 w-3" />Обновить</button>
  );
  const ACTION_BUTTON = "flex w-full items-center gap-3 rounded-xl border border-slate-200 bg-white px-3.5 py-3 text-left text-sm font-semibold text-slate-800 transition-colors hover:border-primary-200 hover:bg-primary-50/50";

  return (
    <Modal
      open={lesson !== null}
      // ЭФ3: in the window of an action the title is the ACTION, under it the lesson (the group and the date); the menu keeps the lesson as the title
      title={mode === "restore" ? SCHEDULE_ACTION_LABEL.restore : mode === "kind" ? CHANGE_KIND_LABEL : title}
      description={mode === "restore" || mode === "kind" ? `${title} · ${subtitle}` : undefined}
      onClose={close}
      busy={busy}
      size="sm"
      aboveLessonPanel={aboveLessonPanel}
      footerClassName={MODAL_ACTIONS_FOOTER_CLASS}
      footer={mode === "menu"
        ? <ModalActions primary={null} onCancel={close} />
        : refused ? <ModalActions primary={null} onCancel={close} cancelLabel="Закрыть" />
        : (
          <ModalActions
            primary={mode === "cancel" ? SCHEDULE_ACTION_LABEL.cancel : mode === "kind" ? labelWithDebt(CHANGE_KIND_BUTTON, issued, "Сохранить") : mode === "restore" ? labelWithDebt(SCHEDULE_ACTION_LABEL.restore, issued) : SCHEDULE_ACTION_LABEL.reschedule}
            tone={mode === "cancel" ? "danger" : "primary"}
            onPrimary={() => void submit()}
            disabled={busy || Boolean(reasonProblem) || restoreWaits || kindWaits || unreadable || ((mode === "cancel" || mode === "reschedule") && examState.blocked) || (mode === "reschedule" && confirmDisabled)}
            busy={busy}
            why={kindWaits ? (kindPreview.preview.status === "failed" ? RETURN_REFUSED_WHY : EFFECTS_LOADING_TEXT) : restoreWaits ? (restorePreview.preview.status === "failed" ? RETURN_REFUSED_WHY : EFFECTS_LOADING_TEXT) : null}
            onCancel={() => { if (moveOnly) close(); else { setMode("menu"); setError(null); } }}
            cancelLabel="Назад"
          />
        )}
    >
      {lesson && (
        <div className="space-y-4 pb-1">
          <div className="space-y-1 text-sm text-slate-600">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {mode !== "restore" && mode !== "kind" && <span>{subtitle}</span>}
              {badge && <span data-testid="sheet-badge" className={`inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold ${badge.className}`}>{badge.label}</span>}
            </p>
            {teacherLine && <p className="font-medium text-slate-800">{teacherLine}</p>}
            {notes.map((line) => <p key={line} className="break-words text-slate-700">{line}</p>)}
            <LessonChips marks={marks} requestHref={requestHref} className="pt-1" />
          </div>

          {byDayOff && mode === "menu" && <SheetDayOffNote name={dayOffName} started={dayOffStarted} moneyRight={moneyRight} />}

          {mode === "menu" && (
            actions.length === 0 ? (
              beforeStudentsText ? <p data-testid="sheet-before-students" className="rounded-xl bg-slate-50 px-3.5 py-3 text-sm font-medium text-slate-700 [overflow-wrap:anywhere]">{beforeStudentsText}</p>
              : notes.length > 0 || byDayOff ? null : <p className="rounded-xl bg-slate-50 px-3.5 py-3 text-sm text-slate-500">С этим уроком ничего сделать нельзя.</p>
            ) : (
              <div className="space-y-2" role="group" aria-label="Действия с уроком">
                {actions.map((action) => {
                  switch (action) {
                    case "assign":
                      return assignLock
                        ? <button key={action} type="button" data-testid="sheet-assign-locked" aria-disabled="true" onClick={(event) => event.preventDefault()} className="flex w-full flex-col items-start gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-sm font-semibold text-slate-500"><span className="flex items-center gap-3"><UserRoundCheck className="h-4 w-4 text-slate-500" />{assignLabel}</span><span className="pl-7 text-xs font-medium text-amber-700">{assignLock}</span></button>
                        : <button key={action} type="button" onClick={() => onAssign?.()} className={ACTION_BUTTON}><UserRoundCheck className="h-4 w-4 text-violet-600" />{assignLabel}</button>;
                    case "reschedule":
                      return <button key={action} type="button" onClick={() => open("reschedule")} className={ACTION_BUTTON}><CalendarClock className="h-4 w-4 text-primary-600" />{SCHEDULE_ACTION_LABEL.reschedule}</button>;
                    case "cancel":
                      return <button key={action} type="button" onClick={() => open("cancel")} className={ACTION_BUTTON}><Ban className="h-4 w-4 text-rose-600" />{SCHEDULE_ACTION_LABEL.cancel}</button>;
                    case "restore":
                      return <button key={action} type="button" data-testid="sheet-restore" onClick={() => open("restore")} className={ACTION_BUTTON}><RotateCcw className="h-4 w-4 text-emerald-600" />{SCHEDULE_ACTION_LABEL.restore}</button>;
                    case "returnHeld":
                      return <button key={action} type="button" data-testid="sheet-return-held" onClick={() => setReturning("held")} className={ACTION_BUTTON}><RotateCcw className="h-4 w-4 text-rose-600" />{SCHEDULE_ACTION_LABEL.returnHeld}</button>;
                    case "undoDecision":
                      return <button key={action} type="button" data-testid="sheet-undo-decision" onClick={() => setReturning("undo")} className={ACTION_BUTTON}><RotateCcw className="h-4 w-4 text-amber-600" />{SCHEDULE_ACTION_LABEL.undoDecision}</button>;
                    case "returnReview":
                      return <button key={action} type="button" data-testid="sheet-return-review" onClick={() => setReturning("review")} className={ACTION_BUTTON}><RotateCcw className="h-4 w-4 text-emerald-600" />{SCHEDULE_ACTION_LABEL.returnReview}</button>;
                    case "mark":
                      return markLock
                        ? <button key={action} type="button" data-testid="sheet-mark-locked" aria-disabled="true" onClick={(event) => event.preventDefault()} className="flex w-full flex-col items-start gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-left text-sm font-semibold text-slate-500"><span className="flex items-center gap-3"><ClipboardCheck className="h-4 w-4 text-slate-500" />{SCHEDULE_ACTION_LABEL.mark}</span><span className="pl-7 text-xs font-medium text-amber-700">{markLock}</span></button>
                        : <button key={action} type="button" onClick={() => onJournal?.()} className={ACTION_BUTTON}><ClipboardCheck className="h-4 w-4 text-primary-600" />{SCHEDULE_ACTION_LABEL.mark}</button>;
                    case "editSeries":
                      return <button key={action} type="button" onClick={onEditSeries} disabled={seriesPending !== null} className={`${ACTION_BUTTON} disabled:cursor-wait disabled:opacity-70`}>{seriesPending === "edit" ? <Loader2 className="h-4 w-4 animate-spin text-primary-600" /> : <Pencil className="h-4 w-4 text-primary-600" />}{SCHEDULE_ACTION_LABEL.editSeries}</button>;
                    case "endSeries":
                      return <button key={action} type="button" onClick={onEndSeries} disabled={seriesPending !== null} className={`${ACTION_BUTTON} disabled:cursor-wait disabled:opacity-70`}>{seriesPending === "end" ? <Loader2 className="h-4 w-4 animate-spin text-rose-600" /> : <X className="h-4 w-4 text-rose-600" />}{SCHEDULE_ACTION_LABEL.endSeries}</button>;
                    case "journal":
                      return <button key={action} type="button" onClick={() => onJournal?.()} className={ACTION_BUTTON}><ExternalLink className="h-4 w-4 text-slate-500" />{SCHEDULE_ACTION_LABEL.journal}</button>;
                  }
                })}
              </div>
            )
          )}

          {mode === "menu" && seriesError && <p role="alert" data-testid="series-error" className="text-sm font-medium text-rose-700">{seriesError}</p>}

          {mode === "reschedule" && (
            <div className="space-y-3">
              <div>
                <label htmlFor="sheet-date" className={LABEL}>Новая дата</label>
                <DateInput id="sheet-date" min={today} value={newDate} onChange={(next) => { setError(null); setNewDate(next); }} className={FIELD} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sheet-start" className={LABEL}>Начало</label>
                  <TimeInput id="sheet-start" value={start} onChange={(next) => { setError(null); setStart(next); }} className={FIELD} />
                </div>
                <div>
                  <label htmlFor="sheet-end" className={LABEL}>Окончание</label>
                  <TimeInput id="sheet-end" placeholder="16:30" value={end} onChange={(next) => { setError(null); setEnd(next); }} className={FIELD} />
                </div>
              </div>
              <div>
                <label htmlFor="sheet-room" className={LABEL}>Кабинет (необязательно)</label>
                <input id="sheet-room" value={room} onChange={(event) => setRoom(event.target.value)} className={FIELD} />
              </div>
              {pending && <p role="status" className="flex items-center gap-1.5 text-xs text-slate-500"><Loader2 className="h-3 w-3 animate-spin" /> Проверяем время…</p>}
              {notRunHint && <p data-testid="move-hint" className="text-xs text-slate-500">{notRunHint}</p>}
              {checkError && (
                <div role="alert" data-testid="move-check-error" className="space-y-1.5">
                  <p className="text-xs font-medium text-rose-700">{checkError.text}</p>
                  {checkError.stale && onRefresh ? refreshButton : !checkError.stale && (
                    <button type="button" onClick={() => setCheckNonce((value) => value + 1)} className={SMALL_BUTTON}><RefreshCw className="h-3 w-3" />Повторить</button>
                  )}
                </div>
              )}
              {checkLines && (
                <div role="status" aria-live="polite" data-testid="move-check" data-code={checkLines.code ?? undefined} className="space-y-1">
                  {checkLines.lines.map((line) => <p key={line} className={`text-xs font-medium ${checkLines.ok ? "text-emerald-700" : "text-rose-700"}`}>{line}</p>)}
                  {checkLines.warnings.map((line) => <p key={line} className="text-xs font-medium text-amber-800">{line}</p>)}
                  {checkLines.stale && onRefresh && refreshButton}
                </div>
              )}
              <ExamBindingNote state={examState} onRetry={loadBinding} />
              <div>
                <label htmlFor="sheet-reason" className={LABEL}>Причина переноса</label>
                <textarea id="sheet-reason" rows={2} value={reason} onChange={(event) => { setError(null); setReason(event.target.value); }} className={`${FIELD} resize-none`} />
              </div>
              <p className="text-xs leading-relaxed text-slate-500">Расписание группы не меняется: переносится только этот урок, на любую дату. Ученики и преподаватель увидят новое время.</p>
            </div>
          )}

          {mode === "menu" && lesson && <SheetWaitingNotice kind={cancellationKind} groupId={groupId} title={title} lesson={lesson} moneyRight={moneyRight} onDecided={(outcome) => onChanged(waitingDecidedToast(outcome))} onAlreadyDecided={() => onReload?.()} onWithdrawn={(text) => onChanged(text)} onWithdrawFailed={() => onReload?.()} />}
          {mode === "menu" && changeKind && (
            <button type="button" data-testid="sheet-change-kind" onClick={() => open("kind")} className={ACTION_BUTTON}>
              <Pencil className="h-4 w-4 text-slate-500" />{CHANGE_KIND_LABEL}
              <span className="ml-auto text-xs font-medium text-slate-500">{changeKind === "centre" ? "по вине центра" : "праздник, выходной"}</span>
            </button>
          )}

          {unreadable && !refused && <IssuedDebtSection block={null} unreadable />}

          {mode === "kind" && (refused ? <MoneyEffectsBlock preview={kindPreview.preview} onRetry={kindPreview.retry} aboveLessonPanel={aboveLessonPanel} /> : <ChangeKindForm kind={kind} onKind={setKind} reason={reason} onReason={(next) => { setError(null); setReason(next); }} busy={busy} removal={removal} issued={issued} preview={askKind ? kindPreview.preview : null} onRetry={kindPreview.retry} centre={askKind ? { loading: kindPreview.preview.status === "loading", text: centreTextOf(previewAnswer), sums: namesSums(previewAnswer) } : null} conflict={debtsFresh?.message || null} />)}

          {mode === "restore" && (
            <RestoreSheetBody preview={restorePreview.preview} onRetry={restorePreview.retry} aboveLessonPanel={aboveLessonPanel} refused={refused} issued={issued} message={debtsFresh?.message || null}
              reason={reason} onReason={(text) => { setError(null); setReason(text); }} silentWhenNone={!moneyRight && cancellationKind === "centre"} centreNote={cancellationKind === "centre" && !(moneyRight && restoreBlockSpeaks(restorePreview.preview))} />
          )}

          {mode === "cancel" && (
            <div className="space-y-3">
              <div>
                <label htmlFor="sheet-reason" className={LABEL}>Причина отмены</label>
                <textarea id="sheet-reason" rows={2} value={reason} onChange={(event) => { setError(null); setReason(event.target.value); }} className={`${FIELD} resize-none`} />
              </div>
              <CancellationKindField canChooseKind={moneyRight} value={kind} onChange={setKind} name="sheet-cancellation-kind" disabled={busy} help={CANCEL_CONSEQUENCES} consequence={{ groupId, lessonId: lesson.id, lessonDate: lesson.date }} />
              {!moneyRight && <CancelConsequence target={{ groupId, lessonId: lesson.id, lessonDate: lesson.date }} />}
              <ExamBindingNote state={examState} onRetry={loadBinding} />
            </div>
          )}

          {mode !== "menu" && !refused && reasonProblem && <p data-testid="reason-hint" className="text-xs text-slate-500">{reasonProblem}</p>}

          {error && (
            <div role="alert" className="space-y-1.5">
              <p className="text-sm font-medium text-rose-700">{error}</p>
              {stale && onRefresh && refreshButton}
            </div>
          )}
        </div>
      )}
      {lesson && (
        <>
          <LessonReturnDialog
            target={returning === "held" ? { groupId, lessonId: lesson.id, lessonDate: lesson.date, subtitle: returnLessonSubtitle(groupName ?? title, lesson.date, lessonStart, lessonEnd, false) } : null}
            aboveLessonPanel={aboveLessonPanel}
            onClose={() => setReturning(null)}
            onStale={onReload}
            onDone={(result, target) => { setReturning(null); onChanged(returnDoneText(target.lessonDate, result.changed), toastWithEffects(result).details); }}
          />
          <UndoDecisionDialog
            target={returning === "undo" ? { lessonId: lesson.id, lessonDate: lesson.date, money: lesson.money } : null}
            aboveLessonPanel={aboveLessonPanel}
            onClose={() => setReturning(null)}
            onDone={(result, done) => { setReturning(null); onChanged(undoToastText(done.money, done.teacherName, movedByOf(result)), []); }}
          />
          <ReturnToReviewDialog
            target={returning === "review" ? { groupId, lessonId: lesson.id, lessonDate: lesson.date, subtitle: returnLessonSubtitle(groupName ?? title, lesson.date, lessonStart, lessonEnd) } : null}
            aboveLessonPanel={aboveLessonPanel}
            onClose={() => setReturning(null)}
            onDone={(result, target) => { setReturning(null); onChanged(returnReviewDoneText(target.lessonDate), toastWithEffects(result).details); }}
          />
        </>
      )}
    </Modal>
  );
}
