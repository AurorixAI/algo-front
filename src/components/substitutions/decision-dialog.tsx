"use client";

import { Select } from "@/components/ui/select";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CalendarClock, Ban, Loader2, Repeat2, UserRoundCheck, XCircle } from "lucide-react";
import { substitutionsApi } from "@/lib/api";
import { formatBusinessDate } from "@/lib/business-time";
import { Modal } from "@/components/ui/modal";
import { opsErrorCode } from "@/lib/ops-errors";
import {
  CANCEL_CONSEQUENCES,
  CANCEL_REASON_LABEL,
  LATE_BANNER_TEXT,
  MOVE_REASON_LABEL,
  NO_FREE_TEACHERS_TEXT,
  REJECT_REASON_LABEL,
  SUBSTITUTE_NOTE_HINT,
  SUGGESTED_CHIP,
  alreadyDecided,
  availableDecisions,
  buildDecide,
  candidateBusyLine,
  canPickCandidate,
  decisionCardTitle,
  decisionHeader,
  decisionReasonKind,
  examDraftCancelText,
  examDraftText,
  examRunningText,
  isLateRequest,
  itemLessonLine,
  moveCheckLines,
  moveCheckParams,
  moveExplain,
  moveFormError,
  needsFreshCandidates,
  noFreeCandidates,
  orderedCandidates,
  reasonLabelOf,
  rejectConsequence,
  substitutionErrorText,
  suggestedLine,
  type MoveForm,
} from "@/lib/substitutions";
import { REASON_LIMITS, reasonProblemFor } from "@/lib/reason-rules";
import type {
  CandidatesOut,
  DecideOut,
  ExamBinding,
  MoveCheckOut,
  SubstitutionDecisionKind,
  SubstitutionItem,
} from "@/lib/substitution-types";
import { DateInput } from "@/components/ui/date-input";
import { TimeInput } from "@/components/ui/time-input";
import { Radio } from "@/components/ui/radio";
import { DeadlineBadge } from "@/components/substitutions/journal-cells";
import { CancellationKindField } from "@/components/attendance/cancellation-kind-field";
import { cancellationKindBody, DEFAULT_CANCELLATION_KIND, type CancellationKind } from "@/lib/payf";
import { useMoneyRight } from "@/lib/use-money-right";
import { PAST_ASSIGN_CARD_REASON, pastSubstituteLockReason } from "@/lib/schedule-card-actions";
import { CancelConsequence } from "@/components/money/cancel-consequence-line";
import { outcomeOf, systemReasonOf } from "@/lib/substitution-outcome";
import { candidateMoneyLines } from "@/lib/lesson-teacher";
import { ModalActions } from "@/components/ui/modal-actions";
import { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";
import { Button } from "@/components/ui/button";

const FIELD_CLASS =
  "w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-900 outline-none transition-all placeholder:text-slate-400 focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/10";
const INPUT_CLASS =
  "w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-primary-500 focus:bg-white focus:ring-2 focus:ring-primary-500/10";

const CARD_ICON: Record<SubstitutionDecisionKind, typeof Repeat2> = {
  substitute: UserRoundCheck,
  reschedule: CalendarClock,
  cancel: Ban,
  reject: XCircle,
};

const CARD_HINT: Record<SubstitutionDecisionKind, string> = {
  substitute: "Другой преподаватель проведёт урок",
  reschedule: "Новая дата и время",
  cancel: "Урока не будет",
  reject: "Урок остаётся за преподавателем",
};

/** The first fortnight of the move form: the lesson's own time, from tomorrow on a new day. */
export function initialMoveForm(item: SubstitutionItem, today: string): MoveForm {
  const date = item.lesson.date >= today ? item.lesson.date : today;
  return {
    newDate: date,
    startTime: item.lesson.startTime,
    endTime: item.lesson.endTime,
    room: "",
    format: item.lesson.format === "online" ? "online" : "offline",
    reason: "",
  };
}

/**
 * M3 (LOGIC-B2): the decision about one request.  Four cards - «Назначить замену», «Перенести урок», «Отменить урок», «Отклонить запрос» -
 * each opens its own form under the head of the request (who, which lesson, why, what the teacher suggested).  The server decides once:
 * if another administrator got there first the dialog shows what happened (409) and only «Закрыть» is left.
 */
export function DecisionDialog({
  item,
  role,
  onClose,
  onDecided,
  onStale,
}: {
  item: SubstitutionItem | null;
  role: "owner" | "admin";
  onClose: () => void;
  onDecided: (out: DecideOut) => void;
  /** The request was decided by somebody else: the list takes the fresh item. */
  onStale: (fresh: SubstitutionItem) => void;
}) {
  if (!item) return null;
  return <DecisionDialogInner key={item.id} item={item} role={role} onClose={onClose} onDecided={onDecided} onStale={onStale} />;
}

function DecisionDialogInner({
  item,
  role,
  onClose,
  onDecided,
  onStale,
}: {
  item: SubstitutionItem;
  role: "owner" | "admin";
  onClose: () => void;
  onDecided: (out: DecideOut) => void;
  onStale: (fresh: SubstitutionItem) => void;
}) {
  const today = formatBusinessDate();
  const late = isLateRequest(item);
  const kinds = availableDecisions(item);
  // Г-3: «Замена» of a lesson that has ended names who held it - the money right's; without it the card is off with its reason and the decision starts on the next card
  const moneyRight = useMoneyRight();
  const substituteLock = pastSubstituteLockReason({ date: item.lesson.date, today, endTime: item.lesson.endTime, moneyRight });
  const [kind, setKind] = useState<SubstitutionDecisionKind>(substituteLock ? kinds.find((entry) => entry !== "substitute") ?? "reject" : "substitute");
  const [candidates, setCandidates] = useState<CandidatesOut | null>(null);
  const [candidatesError, setCandidatesError] = useState<string | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [move, setMove] = useState<MoveForm>(() => initialMoveForm(item, today));
  const [check, setCheck] = useState<MoveCheckOut | null>(null);
  const [checking, setChecking] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  /** W1 F4: why the centre cancels - «по вине центра» is the default (it may be deducted from the students), a holiday never is. */
  const [cancelKind, setCancelKind] = useState<CancellationKind>(DEFAULT_CANCELLATION_KIND);
  const [binding, setBinding] = useState<ExamBinding | null>(null);
  // Г-16 / Р-4: the kind is the money right's; without it the window says what the cancellation does to the students (the server's words) and sends no kind
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);        // a second press in the same tick sees the state of the first one (rule 27)
  const [error, setError] = useState<string | null>(null);
  /** Somebody decided first: the item as it is now. */
  const [stale, setStale] = useState<{ item: SubstitutionItem | null; message: string } | null>(null);
  const candidatesToken = useRef(0);
  const checkToken = useRef(0);

  const loadCandidates = useCallback(async () => {
    const token = ++candidatesToken.current;
    setCandidatesError(null);
    try {
      const out = await substitutionsApi.candidates(item.id);
      if (token !== candidatesToken.current) return;
      setCandidates(out);
      // the colleague the teacher suggested is on offer first, when he is free
      setPick((current) => {
        if (current && out.candidates.some((entry) => entry.teacherId === current && canPickCandidate(entry, out.requesterId))) return current;
        const suggested = out.candidates.find((entry) => entry.suggested && canPickCandidate(entry, out.requesterId));
        return suggested?.teacherId ?? null;
      });
    } catch (failure) {
      if (token !== candidatesToken.current) return;
      setCandidates(null);
      setCandidatesError(substitutionErrorText(failure, "Не удалось загрузить преподавателей. Повторите попытку."));
    }
  }, [item.id]);

  useEffect(() => { void loadCandidates(); }, [loadCandidates]);

  // the exam bound to the lesson changes what «Перенести» and «Отменить» mean
  useEffect(() => {
    let cancelled = false;
    substitutionsApi.detail(item.id)
      .then((out) => { if (!cancelled) setBinding(out.examBinding ?? null); })
      .catch(() => { if (!cancelled) setBinding(null); });
    return () => { cancelled = true; };
  }, [item.id]);

  // the live check of the new time (with a pause for typing)
  const params = useMemo(() => moveCheckParams(move), [move]);
  useEffect(() => {
    if (kind !== "reschedule" || !params || move.newDate < today) { setCheck(null); setCheckError(null); setChecking(false); return undefined; }
    const token = ++checkToken.current;
    setChecking(true);
    // the answer of the previous time no longer describes this one
    setCheck(null);
    const timer = window.setTimeout(() => {
      substitutionsApi.moveCheck(item.id, params)
        .then((out) => { if (token === checkToken.current) { setCheck(out); setCheckError(null); } })
        .catch((failure) => { if (token === checkToken.current) { setCheck(null); setCheckError(substitutionErrorText(failure)); } })
        .finally(() => { if (token === checkToken.current) setChecking(false); });
    }, 400);
    return () => { window.clearTimeout(timer); };
  }, [kind, params, move.newDate, today, item.id]);

  const pickedName = candidates?.candidates.find((entry) => entry.teacherId === pick)?.name ?? null;

  const problem = (() => {
    if (kind === "substitute") return pick ? null : "Выберите преподавателя";
    if (kind === "reschedule") return moveFormError(move, item, today);
    return reasonProblemFor(decisionReasonKind(kind), reason);
  })();
  const examBlocksCancel = kind === "cancel" && binding?.state === "ok" && binding.canCancel === false;
  const blocked = Boolean(problem) || examBlocksCancel || (kind === "reschedule" && check !== null && !check.ok);

  const submit = async () => {
    if (busy || sending.current) return;
    setTouched(true);
    if (blocked) return;
    sending.current = true;
    setBusy(true);
    setError(null);
    try {
      const body = buildDecide(kind, { teacherId: pick, note, reason, move, ...cancellationKindBody(cancelKind, moneyRight) });
      const out = await substitutionsApi.decide(item.id, body);
      onDecided(out);
    } catch (failure) {
      const decided = alreadyDecided(failure);
      if (decided) {
        setStale(decided);
        if (decided.item) onStale(decided.item);
      } else {
        setError(substitutionErrorText(failure, undefined, { teacherName: pickedName }));
        if (needsFreshCandidates(failure) || opsErrorCode(failure) === "TEACHER_BUSY") { setPick(null); void loadCandidates(); }
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const submitLabel = kind === "substitute" ? "Назначить замену" : kind === "reschedule" ? "Перенести урок" : kind === "cancel" ? "Отменить урок" : "Отклонить запрос";

  return (
    <Modal
      open
      title={decisionHeader(item)}
      description={itemLessonLine(item)}
      onClose={onClose}
      busy={busy}
      size="lg"
      footerClassName={MODAL_ACTIONS_FOOTER_CLASS}
      footer={stale
        ? <ModalActions primary="Закрыть" onPrimary={onClose} />
        : <ModalActions primary={submitLabel} onPrimary={() => void submit()} tone={kind === "cancel" ? "danger" : "primary"} undoes={kind === "cancel"} disabled={busy || (touched && blocked)} busy={busy} onCancel={onClose} />}
    >
      {stale ? (
        <StaleBody message={stale.message} item={stale.item ?? item} />
      ) : (
        <DecisionBody
          item={item}
          role={role}
          late={late}
          kinds={kinds}
          kind={kind}
          candidates={candidates}
          candidatesError={candidatesError}
          pick={pick}
          note={note}
          move={move}
          check={check}
          checking={checking}
          checkError={checkError}
          reason={reason}
          cancelKind={cancelKind}
          onCancelKind={setCancelKind}
          canChooseKind={moneyRight}
          substituteLock={substituteLock}
          binding={binding}
          problem={touched ? problem : null}
          busy={busy}
          error={error}
          onKind={(next) => { setKind(next); setError(null); setTouched(false); }}
          onPick={(id) => { setPick(id); setError(null); }}
          onNote={setNote}
          onMove={(patch) => { setMove((previous) => ({ ...previous, ...patch })); setError(null); }}
          onReason={(value) => { setReason(value); setError(null); }}
          onRetryCandidates={() => void loadCandidates()}
        />
      )}
    </Modal>
  );
}

/** 409 SUBSTITUTION_ALREADY_DECIDED: the sentence and the request as it is now. */
export function StaleBody({ message, item }: { message: string; item: SubstitutionItem }) {
  return (
    <div role="alert" className="space-y-3 pb-1">
      <p className="flex items-center gap-2 text-sm font-semibold text-slate-900">
        <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
        {message}
      </p>
      <p className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-sm text-slate-700">
        {item.status === "pending" ? "Запрос ещё ждёт решения." : outcomeOf(item, "manager").text}
      </p>
    </div>
  );
}

/** The inside of the dialog: the head of the request, the four cards and the form of the chosen one. */
export function DecisionBody({
  item, role, late, kinds, kind, candidates, candidatesError, pick, note, move, check, checking, checkError, reason, cancelKind, onCancelKind, canChooseKind, substituteLock, binding,
  problem, busy, error, onKind, onPick, onNote, onMove, onReason, onRetryCandidates,
}: {
  item: SubstitutionItem;
  role: "owner" | "admin";
  late: boolean;
  kinds: SubstitutionDecisionKind[];
  kind: SubstitutionDecisionKind;
  candidates: CandidatesOut | null;
  candidatesError: string | null;
  pick: string | null;
  note: string;
  move: MoveForm;
  check: MoveCheckOut | null;
  checking: boolean;
  checkError: string | null;
  reason: string;
  cancelKind: CancellationKind;
  onCancelKind: (kind: CancellationKind) => void;
  /** The money right: the kind of the cancellation is chosen only with it; without it the sentence of the server stands there. */
  canChooseKind: boolean;
  /** Why «Замена» is off (a past lesson, no money right); null: it is open. */
  substituteLock: string | null;
  binding: ExamBinding | null;
  problem: string | null;
  busy: boolean;
  error: string | null;
  onKind: (kind: SubstitutionDecisionKind) => void;
  onPick: (teacherId: string) => void;
  onNote: (value: string) => void;
  onMove: (patch: Partial<MoveForm>) => void;
  onReason: (value: string) => void;
  onRetryCandidates: () => void;
}) {
  // a phone: the choice of the kind sits under the reason, below the fold of the scrolling body - it is brought into view when «Отменить урок» is chosen, not left to be guessed
  const kindRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (kind === "cancel") kindRef.current?.scrollIntoView({ block: "nearest" }); }, [kind]);
  const suggested = suggestedLine(item);
  const lines = check ? moveCheckLines(check, item.group.name) : null;
  const examTitle = binding?.state === "ok" ? (binding.title ?? "").trim() : "";
  const reasonText = systemReasonOf(item)?.label ?? (item.reasonLabel || reasonLabelOf(item.reasonCode));
  return (
    <div className="space-y-5 pb-1">
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          {reasonText && <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs font-semibold text-slate-700">{reasonText}</span>}
          <DeadlineBadge item={item} />
        </div>
        {item.comment && <p className="mt-2 break-words text-sm text-slate-800">{item.comment}</p>}
        {suggested && <p className="mt-2 text-xs font-medium text-slate-600">{suggested}</p>}
      </div>

      {late && <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium leading-relaxed text-amber-900">{LATE_BANNER_TEXT}</p>}

      <div role="radiogroup" aria-label="Решение" className="grid grid-cols-1 gap-2 sm:grid-cols-2">      {/* G3M Ф10: a phone - one option per row over the whole width (two columns squeezed the words to 2-3 per line) */}
        {kinds.map((entry) => {
          const Icon = CARD_ICON[entry];
          const checked = entry === kind;
          const locked = entry === "substitute" && substituteLock !== null;
          return (
            <label
              key={entry}
              className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors focus-within:ring-2 focus-within:ring-primary-500/30 ${
                checked ? (entry === "cancel" ? "cursor-pointer border-rose-400 bg-rose-50/60" : "cursor-pointer border-primary-500 bg-primary-50/60") : locked ? "cursor-not-allowed border-slate-200 bg-slate-50" : "cursor-pointer border-slate-200 bg-white hover:bg-slate-50"
              }`}
            >
              <Radio bare name="substitution-decision" value={entry} checked={checked} disabled={busy || locked} onChange={() => onKind(entry)} />
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${checked ? (entry === "cancel" ? "text-rose-600" : "text-primary-600") : "text-slate-500"}`} />
              <span className="min-w-0">
                <span className="block text-sm font-semibold leading-snug text-slate-900">{decisionCardTitle(entry, late)}</span>
                <span className="mt-0.5 block text-xs leading-snug text-slate-500">{locked ? PAST_ASSIGN_CARD_REASON : CARD_HINT[entry]}</span>
              </span>
            </label>
          );
        })}
      </div>

      {kind === "substitute" && (
        <SubstituteForm
          candidates={candidates}
          candidatesError={candidatesError}
          requesterId={item.teacher.id}
          pick={pick}
          note={note}
          role={role}
          busy={busy}
          onPick={onPick}
          onNote={onNote}
          onRetry={onRetryCandidates}
        />
      )}

      {kind === "reschedule" && (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <label className="col-span-2 text-xs font-semibold text-slate-500 sm:col-span-1">Новая дата
              <DateInput value={move.newDate} min={formatBusinessDate()} disabled={busy} onChange={(next) => onMove({ newDate: next })} wrapperClassName="mt-1" className={INPUT_CLASS} />
            </label>
            <label className="text-xs font-semibold text-slate-500">Начало
              <TimeInput value={move.startTime} disabled={busy} onChange={(next) => onMove({ startTime: next })} wrapperClassName="mt-1" className={INPUT_CLASS} />
            </label>
            <label className="text-xs font-semibold text-slate-500">Окончание
              <TimeInput value={move.endTime} disabled={busy} onChange={(next) => onMove({ endTime: next })} wrapperClassName="mt-1" className={INPUT_CLASS} />
            </label>
            <label className="text-xs font-semibold text-slate-500">Кабинет (необязательно)
              <input type="text" value={move.room} maxLength={200} disabled={busy} onChange={(event) => onMove({ room: event.target.value })} className={`${INPUT_CLASS} mt-1`} />
            </label>
            <label className="text-xs font-semibold text-slate-500">Формат
              <Select value={move.format} disabled={busy} onChange={(event) => onMove({ format: event.target.value as "offline" | "online" })} options={[{ value: "offline", label: "Офлайн" }, { value: "online", label: "Онлайн" }]} className="mt-1" buttonClassName="py-2 font-normal" />
            </label>
          </div>
          <MoveCheck lines={lines} checking={checking} error={checkError} />
          <div>
            <label htmlFor="substitution-move-reason" className="mb-1.5 block text-[13px] font-semibold text-slate-500">{MOVE_REASON_LABEL}</label>
            <textarea id="substitution-move-reason" value={move.reason} rows={2} maxLength={REASON_LIMITS.cancel.max} disabled={busy} onChange={(event) => onMove({ reason: event.target.value })} className={FIELD_CLASS} />
          </div>
          <p className="text-xs leading-relaxed text-slate-500">{moveExplain(candidates?.candidates.find((entry) => entry.isDefaultTeacher)?.name ?? item.teacher.name)}</p>
          {examTitle && <p role="status" className="text-xs font-medium text-amber-800">{examDraftText(examTitle)}</p>}
        </div>
      )}

      {kind === "cancel" && (
        <div className="space-y-3">
          <div>
            <label htmlFor="substitution-cancel-reason" className="mb-1.5 block text-[13px] font-semibold text-slate-500">{CANCEL_REASON_LABEL}</label>
            <textarea id="substitution-cancel-reason" value={reason} rows={2} maxLength={REASON_LIMITS.cancel.max} disabled={busy} onChange={(event) => onReason(event.target.value)} className={FIELD_CLASS} />
          </div>
          <div ref={kindRef}>
            <CancellationKindField canChooseKind={canChooseKind} value={cancelKind} onChange={onCancelKind} name="decision-cancellation-kind" disabled={busy} help={CANCEL_CONSEQUENCES} consequence={{ groupId: item.group.id, lessonId: item.lesson.lessonId, lessonDate: item.lesson.date }} />
            {!canChooseKind && <CancelConsequence target={{ groupId: item.group.id, lessonId: item.lesson.lessonId, lessonDate: item.lesson.date }} />}
          </div>
          {binding?.state === "ok" && examTitle && (binding.canCancel === false
            ? <p role="alert" className="text-xs font-semibold text-rose-700">{examRunningText(examTitle)}</p>
            : <p role="status" className="text-xs font-medium text-amber-800">{examDraftCancelText(examTitle)}</p>)}
          {binding?.state === "unavailable" && <p role="alert" className="text-xs font-medium text-rose-700">Не удалось проверить экзамены группы. Повторите попытку.</p>}
        </div>
      )}

      {kind === "reject" && (
        <div className="space-y-3">
          <div>
            <label htmlFor="substitution-reject-reason" className="mb-1.5 block text-[13px] font-semibold text-slate-500">{REJECT_REASON_LABEL}</label>
            <textarea id="substitution-reject-reason" value={reason} rows={2} maxLength={REASON_LIMITS.reject.max} disabled={busy} onChange={(event) => onReason(event.target.value)} className={FIELD_CLASS} />
          </div>
          <p className="text-xs leading-relaxed text-slate-600">{rejectConsequence(item.teacher.name)}</p>
        </div>
      )}

      {problem && <p role="alert" className="text-xs font-medium text-rose-600">{problem}</p>}
      {error && <p role="alert" className="text-sm font-medium text-rose-700">{error}</p>}
    </div>
  );
}

function MoveCheck({ lines, checking, error }: { lines: ReturnType<typeof moveCheckLines> | null; checking: boolean; error: string | null }) {
  if (error) return <p role="alert" className="text-xs font-medium text-rose-700">{error}</p>;
  if (!lines) return checking ? <p role="status" className="flex items-center gap-1.5 text-xs text-slate-500"><Loader2 className="h-3 w-3 animate-spin" /> Проверяем время…</p> : null;
  return (
    <div role="status" aria-live="polite" className="space-y-1">
      {lines.lines.map((line) => (
        <p key={line} className={`text-xs font-medium ${lines.ok ? "text-emerald-700" : "text-rose-700"}`}>{line}</p>
      ))}
      {lines.warnings.map((line) => <p key={line} className="text-xs font-medium text-amber-800">{line}</p>)}
    </div>
  );
}

export function SubstituteForm({
  candidates, candidatesError, requesterId, pick, note, role, busy, onPick, onNote, onRetry,
}: {
  candidates: CandidatesOut | null;
  candidatesError: string | null;
  requesterId: string;
  pick: string | null;
  note: string;
  role: "owner" | "admin";
  busy: boolean;
  onPick: (teacherId: string) => void;
  onNote: (value: string) => void;
  onRetry: () => void;
}) {
  if (candidatesError) {
    return (
      <div role="alert" className="space-y-2">
        <p className="text-sm font-medium text-rose-700">{candidatesError}</p>
        <Button type="button" onClick={onRetry} variant="secondary" size="sm">Повторить</Button>
      </div>
    );
  }
  if (!candidates) {
    return <p role="status" className="flex items-center gap-2 py-3 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Загружаем преподавателей…</p>;
  }
  const list = orderedCandidates(candidates.candidates);
  return (
    <div className="space-y-3">
      {list.length === 0 || noFreeCandidates(list, requesterId) ? (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-900">{NO_FREE_TEACHERS_TEXT}</p>
      ) : null}
      {list.length > 0 && (
        <ul role="radiogroup" aria-label="Заменяющий" className="max-h-60 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {list.map((candidate) => {
            const selectable = canPickCandidate(candidate, requesterId) && !busy;
            const checked = pick === candidate.teacherId;
            return (
              <li key={candidate.teacherId}>
                <label className={`flex items-start gap-3 px-3.5 py-3 text-sm ${selectable ? "cursor-pointer hover:bg-slate-50" : "cursor-not-allowed bg-slate-50/60"} ${checked ? "bg-primary-50/50" : ""}`}>
                  <Radio
                    name="substitute-teacher"
                    value={candidate.teacherId}
                    checked={checked}
                    disabled={!selectable}
                    onChange={() => onPick(candidate.teacherId)}
                    className="mt-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={`font-medium ${selectable ? "text-slate-900" : "text-slate-500"}`}>{candidate.name}</span>
                      {candidate.suggested && <span className="rounded-md bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-800">{SUGGESTED_CHIP}</span>}
                    </span>
                    {candidate.busy && <span className="mt-0.5 block text-xs font-medium text-amber-700">{candidateBusyLine(candidate.busyWith)}</span>}
                    {candidateMoneyLines(candidate, role).map((line) => <span key={line} className="mt-0.5 block text-xs text-slate-500">{line}</span>)}
                  </span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <div>
        <label htmlFor="substitution-note" className="mb-1.5 block text-[13px] font-semibold text-slate-500">Комментарий (необязательно)</label>
        <textarea id="substitution-note" value={note} rows={2} maxLength={300} disabled={busy} onChange={(event) => onNote(event.target.value)} className={FIELD_CLASS} />
      </div>
      <p className="text-xs leading-relaxed text-slate-500">{SUBSTITUTE_NOTE_HINT}</p>
    </div>
  );
}

