"use client";

import { useCallback, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { ModalActions } from "@/components/ui/modal-actions";
import { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";

export const CANCEL_RESULT_TITLE = "Урок отменён";
export const CANCEL_RESULT_CLOSE = "Понятно";

/**
 * DAYOFF-2А Э4 (К22): what the server says after the teacher's «Урока не было» («26.11 — выходной день центра (Хайит)»; «Отмену подтвердит администратор. Отменённый урок в зарплату не входит.») stands INSIDE a window «Урок отменён» with one button «Понятно»,
 * not in a strip under the dimmed panel.  The words are the server's, one paragraph per note; a teacher gets no word about money that the server did not say to him.
 */
export function useCancelResult(): { node: React.ReactNode; show: (notes: string[]) => void } {
  const [notes, setNotes] = useState<string[] | null>(null);
  const close = useCallback(() => setNotes(null), []);
  const show = useCallback((next: string[]) => setNotes(next.length > 0 ? [...next] : null), []);
  const node = (
    <Modal
      open={notes !== null}
      title={CANCEL_RESULT_TITLE}
      onClose={close}
      size="sm"
      footerClassName={MODAL_ACTIONS_FOOTER_CLASS}
      footer={<ModalActions primary={CANCEL_RESULT_CLOSE} onPrimary={close} testId="cancel-result-close" />}
    >
      <div className="space-y-2 pb-2" data-testid="cancel-result">
        {(notes ?? []).map((line) => <p key={line} className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-800 [overflow-wrap:anywhere]">{line}</p>)}
      </div>
    </Modal>
  );
  return { node, show };
}
