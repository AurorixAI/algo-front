"use client";

import { useEffect, useState } from "react";
import { orgApi } from "@/lib/api";
import { isShownChanged, leaveToastLines, logicaError } from "@/lib/payments-logica";
import { Modal } from "@/components/ui/modal";
import { SettleBlock, SettleStatus, useSettle } from "@/components/payments/settle-block";
import { ModalActions } from "@/components/ui/modal-actions";
import { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";
import { useStaleWindow } from "@/lib/use-transfer-stale";
import { StaleNotice } from "@/components/money/stale-notice";
import { LessonNotMarkedNotice, useOpenUnmarked } from "@/components/money/lesson-not-marked-notice";
import { lessonNotMarkedOfError, type LessonNotMarked } from "@/lib/lesson-not-marked";

/**
 * «Убрать ученика из группы?» with the money: the server says what is left on the account after leaving; the owner chooses per
 * membership (keep / forgive the debt / give the advance back) and everything runs in one transaction after the stay is closed.
 * A payment that came in meanwhile (or a midnight) is caught (409 `BALANCE_CHANGED`, «Сумма изменилась, откройте окно заново»): nothing is written, the window STAYS open, the calm sentence stands above the numbers, the numbers are read again and the page behind is told (`onStale`); the next opening reads the probe again.
 * A role the server does not give the preview to (or an older server) leaves the plain way.
 */
export function LeaveStudentDialog({
  open, groupId, studentId, studentName, groupName, onClose, onLeft, onLegacy, onStale,
}: {
  open: boolean;
  groupId: string;
  studentId: string;
  studentName: string;
  /** PAY-TAILS Б11.22 п.4: the group the student is taken out of - from a card of a student with several groups it is not otherwise seen. */
  groupName?: string;
  onClose: () => void;
  /** The student left; `lines` are the settled sums for a toast («Возвращено 135 000 сум»). */
  onLeft: (lines: string[]) => void;
  /** The preview is not offered to this role: leave the old way (the caller's own removal). */
  onLegacy?: () => Promise<void> | void;
  /** The shown numbers are out of date (the server refused, nothing written): the page behind reads its data again; the window itself stays and says it. */
  onStale?: (message: string) => void;
}) {
  const settle = useSettle(() => orgApi.getLeavePreview(groupId, studentId), open, `${groupId}:${studentId}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // LEDGER-FREEZE Б3: a lesson that has begun is not marked - the probe says it, the save refuses with the same words (409): the plaque, the main button leads to the lesson
  const [refusedSave, setRefusedSave] = useState<LessonNotMarked | null>(null);
  useEffect(() => { setRefusedSave(null); }, [open, groupId, studentId]);
  const notMarked = refusedSave ?? settle.preview?.lessonNotMarked ?? null;
  const way = useOpenUnmarked(notMarked, onClose);
  const { stale, markStale, clearStale } = useStaleWindow();
  useEffect(() => { if (open) clearStale(); }, [open, groupId, studentId, clearStale]);

  const legacy = Boolean(settle.failure?.refused);

  const submit = async () => {
    if (busy || notMarked) return;
    setError(null);
    clearStale();
    if (legacy) {
      setBusy(true);
      try {
        await onLegacy?.();
        onClose();
      } catch (cause) {
        setError(logicaError(cause, "Не удалось убрать ученика").message);
      } finally {
        setBusy(false);
      }
      return;
    }
    if (!settle.preview) return;
    if (settle.problem) { setError(settle.problem); return; }
    setBusy(true);
    try {
      const names = Object.fromEntries(settle.preview.memberships.map((item) => [item.membership_id, item.group_name]));
      const result = await orgApi.leaveStudent(groupId, studentId, { settle: settle.settle });
      onLeft(leaveToastLines(result, settle.preview.memberships.length > 1 ? names : {}));
      onClose();
    } catch (cause) {
      const refused = lessonNotMarkedOfError(cause);
      const failure = logicaError(cause, "Не удалось убрать ученика");
      if (refused) setRefusedSave(refused);
      else if (isShownChanged(failure)) { markStale(); settle.reload(); onStale?.(failure.message); }
      else setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const ready = legacy || (settle.preview !== null && !settle.loading);

  return (
    <Modal
      open={open}
      title="Убрать ученика из группы?"
      description={groupName ? `${studentName} · ${groupName}` : studentName}
      notice={stale ? <StaleNotice /> : undefined}
      onClose={onClose}
      busy={busy}
      footerClassName={MODAL_ACTIONS_FOOTER_CLASS} footer={notMarked ? <ModalActions primary={way.label} onPrimary={way.go} onCancel={onClose} testId="leave-open-lesson" /> : <ModalActions primary="Убрать из группы" onPrimary={() => void submit()} tone="danger" disabled={busy || !ready} busy={busy} onCancel={onClose} />}
    >
      <div className="space-y-3 pb-2">
        {notMarked && <LessonNotMarkedNotice value={notMarked} />}
        {!notMarked && <SettleStatus loading={settle.loading} failure={settle.failure} onRetry={settle.reload} />}
        {settle.preview && !legacy && !notMarked && (
          <SettleBlock preview={settle.preview} choices={settle.choices} onChoice={settle.setChoice} disabled={busy} showGroup={settle.preview.memberships.length > 1} />
        )}
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
      </div>
    </Modal>
  );
}
