"use client";

import { IssuedDebtSection } from "@/components/money/issued-debt-block";
import { useEffect, useState } from "react";
import { isAttendanceConflict } from "@/lib/attendance-ops";
import { orgApi } from "@/lib/api";
import {
  RETURN_LESSON_EXPLAIN,
  RETURN_LESSON_LABEL,
  RETURN_REASON_HINT,
  RETURN_REFUSED_WHY,
  RETURN_REASON_LABEL,
  RETURN_REASON_PLACEHOLDER,
  RETURN_REVIEW_EXPLAIN,
  RETURN_REVIEW_PAY,
  RETURN_REVIEW_TITLE,
  RETURN_REVIEW_NONE_TEXT,
  RETURN_TO_REVIEW_LABEL,
  returnErrorText,
  returnTitle,
  validateReturnReason,
} from "@/lib/lesson-return";
import { effectsAllowConfirm, isFinalRefusal } from "@/lib/money-preview";
import { EFFECTS_LOADING_TEXT } from "@/lib/money-effects";
import { useMoneyPreview } from "@/lib/use-money-preview";
import { useDialogAction } from "@/lib/use-dialog-action";
import type { ReturnHeldLessonResult, RestoreLessonResult } from "@/lib/ops-b-types";
import { REASON_MAX } from "@/lib/payments";
import { DRY_RUN_REASON } from "@/lib/dry-run";
import { Modal } from "@/components/ui/modal";
import { ModalActions } from "@/components/ui/modal-actions";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { MoneyEffectsBlock } from "@/components/money/money-effects-block";
import { DialogError } from "@/components/money/dialog-error";
import { RestoreConsequences, useRestorePreview } from "./restore-consequences";
import { conflictBlockOf, confirmDebtsBody, issuedOfAnswer, issuedUnreadableOfAnswer, labelWithDebt, type IssuedBlock } from "@/lib/issued-debt";

export interface ReturnLessonTarget {
  groupId: string;
  lessonId: string;
  /** `YYYY-MM-DD` */
  lessonDate: string;
  /** FRONT-TAILS-2 Г2: «Математика · вт, 8 декабря · 12:47–12:52» (`returnLessonSubtitle`) - under the title of the window; none - the window says only the day it already has in the title. */
  subtitle?: string;
}

const FIELD = "w-full resize-none rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10";

/** The reason field of both dialogs. */
function ReasonField({ id, value, onChange, disabled }: { id: string; value: string; onChange: (text: string) => void; disabled: boolean }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-semibold text-slate-600">{RETURN_REASON_LABEL}</label>
      <textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} maxLength={REASON_MAX} rows={3} autoFocus disabled={disabled} placeholder={RETURN_REASON_PLACEHOLDER} className={FIELD} />
      <p className="text-xs text-slate-600">{RETURN_REASON_HINT}</p>
    </div>
  );
}

/**
 * Money-1 A2: «Вернуть урок» - a HELD lesson goes back to «не проведён» (owner / administrator with the money right).  The dry run of the server says what it does to the packs of
 * the students and the saved sheets BEFORE the button can be pressed (I-5); a reason is required; the month of the teacher must be open (otherwise the sentence of the server and
 * «Переоткрыть месяц»).  The answer carries the same block for the toast.
 */
export function LessonReturnDialog({
  target, onClose, onDone, onStale, aboveLessonPanel = false,
}: {
  target: ReturnLessonTarget | null;
  onClose: () => void;
  onDone: (result: ReturnHeldLessonResult, target: ReturnLessonTarget) => void;
  /** R3 #11: somebody changed the lesson after the window read it (409 `ATTENDANCE_CONFLICT`): the page behind reads it again. */
  onStale?: () => void;
  aboveLessonPanel?: boolean;
}) {
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  /** R3 #11: the version of the lesson the dry run read - the request carries it (`expectedVersion` is required), so a late duplicate cannot return the lesson twice. */
  const [version, setVersion] = useState<number | undefined>(undefined);
  const key = target ? `${target.groupId}|${target.lessonId}|${target.lessonDate}` : null;
  const { busy, error, setError, closed, run } = useDialogAction(key);
  const { preview, retry } = useMoneyPreview(key, (signal) => {
    if (!target) return Promise.reject(new Error("no target"));
    return orgApi.returnHeldLesson(target.groupId, { lessonDate: target.lessonDate, lessonId: target.lessonId, reason: DRY_RUN_REASON, dryRun: true }, signal)
      .then((answer) => { setVersion(answer.version); return answer; });
  });
  useEffect(() => { setReason(""); setReasonError(null); setVersion(undefined); }, [key]);

  const canSend = effectsAllowConfirm(preview) && version !== undefined;
  const submit = async () => {
    if (!target || busy || !canSend || version === undefined) return;
    const problem = validateReturnReason(reason);
    if (problem) { setReasonError(problem); return; }
    await run(async () => {
      const result = await orgApi.returnHeldLesson(target.groupId, {
        lessonDate: target.lessonDate, lessonId: target.lessonId, reason: reason.trim(), expectedVersion: version,
      });
      onDone(result, target);
    }, (cause) => {
      // the lesson was changed (or returned and held again) after the window read it: read it again - the person looks at the new state and asks once more
      if (isAttendanceConflict(cause)) { setVersion(undefined); retry(); onStale?.(); }
    });
  };

  return (
    <Modal
      open={target !== null}
      title={target ? returnTitle(target.lessonDate) : RETURN_LESSON_LABEL}
      description={target?.subtitle || undefined}
      onClose={onClose}
      busy={busy}
      aboveLessonPanel={aboveLessonPanel}
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={(
        // UX pack №12 / rule 3: the lesson can be held again - the main button is blue and names the action; off - with the line «почему»
        <ConfirmFooter
          primary={RETURN_LESSON_LABEL}
          submitFor="lesson-return-form"
          busy={busy}
          disabled={!canSend || validateReturnReason(reason) !== null}
          why={!canSend ? (preview.status === "failed" ? RETURN_REFUSED_WHY : EFFECTS_LOADING_TEXT) : validateReturnReason(reason)}
          whyId="lesson-return-why"
          onCancel={onClose}
          testId="lesson-return-submit"
        />
      )}
    >
      <form id="lesson-return-form" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); void submit(); }} className="space-y-3 pb-2" noValidate>
        <p className="text-sm leading-6 text-slate-700">{RETURN_LESSON_EXPLAIN}</p>
        <MoneyEffectsBlock preview={preview} onRetry={retry} aboveLessonPanel={aboveLessonPanel} noneText={RETURN_REVIEW_NONE_TEXT} />
        <ReasonField id="lesson-return-reason" value={reason} onChange={(text) => { setReason(text); setReasonError(null); setError(null); }} disabled={busy} />
        {reasonError && <p role="alert" className="text-xs font-medium text-rose-700">{reasonError}</p>}
        <DialogError error={error} closed={closed} text={returnErrorText} onReopened={() => { setError(null); retry(); }} aboveLessonPanel={aboveLessonPanel} />
      </form>
    </Modal>
  );
}

/**
 * Money-1 A2: «Вернуть на отметку» - «Урока не было» said by mistake for a lesson that had begun: it goes back to «Уроки без отметки» (owner / administrator with the money right, an
 * open month).  The server has no dry run for it, so the consequence is said in the window by the rule (the deduction of a cancellation «по вине центра» goes away; the teacher is paid
 * when the lesson is held); the answer carries the real block for the toast.
 */
export function ReturnToReviewDialog({
  target, onClose, onDone, aboveLessonPanel = false,
}: {
  target: ReturnLessonTarget | null;
  onClose: () => void;
  onDone: (result: RestoreLessonResult, target: ReturnLessonTarget) => void;
  aboveLessonPanel?: boolean;
}) {
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const key = target ? `${target.groupId}|${target.lessonId}|${target.lessonDate}` : null;
  const { busy, error, setError, closed, run } = useDialogAction(key);
  // R3 #23: the dry run of the return (`dryRun: true`) says what it does to the deductions of the students and the saved sheets BEFORE the button can be pressed
  const { preview, retry } = useRestorePreview(target);
  // DAYOFF-2А Э2: what was handed out of the recalculation that goes away (the dry run), and the FRESH block of a 409 «список долгов изменился» (it replaces the first one; nothing is closed)
  const [fresh, setFresh] = useState<{ block: IssuedBlock; message: string } | null>(null);
  useEffect(() => { setReason(""); setReasonError(null); setFresh(null); }, [key]);
  const issued = fresh?.block ?? (preview.status === "ready" ? issuedOfAnswer(preview.answer) : null);
  // ЭФ2: a refusal that a repeat cannot change (a live day off, no money right, before the start of the accounting, a closed month) is the sentence of the server and «Закрыть»: no field, no promise
  const refused = isFinalRefusal(preview);
  // S-Y1: `issued` came but cannot be read: the words stand in the place of the block and the button is off
  const unreadable = fresh === null && preview.status === "ready" && issuedUnreadableOfAnswer(preview.answer);

  const submit = async () => {
    if (!target || busy || !effectsAllowConfirm(preview) || unreadable) return;
    const problem = validateReturnReason(reason);
    if (problem) { setReasonError(problem); return; }
    await run(async () => {
      const result = await orgApi.restoreLesson(target.groupId, { lessonId: target.lessonId, lessonDate: target.lessonDate, reason: reason.trim(), ...confirmDebtsBody(issued) });
      onDone(result, target);
    }, (cause) => {
      const changed = conflictBlockOf(cause);
      if (changed) setFresh(changed);
    });
  };

  return (
    <Modal
      open={target !== null}
      title={RETURN_REVIEW_TITLE}
      description={target?.subtitle || undefined}
      onClose={onClose}
      busy={busy}
      aboveLessonPanel={aboveLessonPanel}
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={refused ? <ModalActions primary={null} onCancel={onClose} cancelLabel="Закрыть" testId="return-review-close" /> : (
        <ConfirmFooter
          primary={labelWithDebt(RETURN_TO_REVIEW_LABEL, issued, RETURN_LESSON_LABEL)}
          submitFor="return-review-form"
          busy={busy}
          disabled={!effectsAllowConfirm(preview) || unreadable || validateReturnReason(reason) !== null}
          why={!effectsAllowConfirm(preview) ? (preview.status === "failed" ? RETURN_REFUSED_WHY : EFFECTS_LOADING_TEXT) : unreadable ? null : validateReturnReason(reason)}
          whyId="return-review-why"
          onCancel={onClose}
          testId="return-review-submit"
        />
      )}
    >
      <form id="return-review-form" onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); void submit(); }} className="space-y-3 pb-2" noValidate>
        {refused ? (
          <RestoreConsequences preview={preview} onRetry={retry} aboveLessonPanel={aboveLessonPanel} />
        ) : (
          <>
            <div className="space-y-1 text-sm leading-6 text-slate-700">
              <p>{RETURN_REVIEW_EXPLAIN}</p>
              <p>{RETURN_REVIEW_PAY}</p>
            </div>
            <RestoreConsequences preview={preview} onRetry={retry} aboveLessonPanel={aboveLessonPanel} noneText={RETURN_REVIEW_NONE_TEXT} noneClassName="pb-3" issued={issued} issuedMessage={fresh?.message || null} />
            {unreadable && <IssuedDebtSection block={null} unreadable />}
            <ReasonField id="return-review-reason" value={reason} onChange={(text) => { setReason(text); setReasonError(null); setError(null); }} disabled={busy} />
            {reasonError && <p role="alert" className="text-xs font-medium text-rose-700">{reasonError}</p>}
            <DialogError error={conflictBlockOf(error) ? null : error} closed={closed} text={returnErrorText} onReopened={() => { setError(null); retry(); }} aboveLessonPanel={aboveLessonPanel} />
          </>
        )}
      </form>
    </Modal>
  );
}
