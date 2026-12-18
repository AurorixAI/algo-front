"use client";

import { useEffect, useState } from "react";
import { orgApi } from "@/lib/api";
import { isCancelRefused, type GroupPrices, type HistoryItemView } from "@/lib/group-price";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter, MONEY_WINDOW_QUESTION } from "@/components/money/dialog-footer";
import { Modal } from "@/components/ui/modal";
import { IssuedDebtSection, IssuedRefusal } from "@/components/money/issued-debt-block";
import { MoneyEffectsBlock } from "@/components/money/money-effects-block";
import { PROBE_FAILED_TEXT } from "@/lib/money-effects";
import { usePriceCancelCheck } from "@/lib/use-price-cancel-check";

/**
 * «Отменить» a SCHEDULED group price (a row that starts after today): the row is taken back (DELETE) after a confirmation.
 * The server refuses a price that is in force already (409) and one that is gone (404): its words are shown, nothing is
 * left to confirm and the block reads the price again (`onRefused`).
 */
export function GroupPriceCancelDialog({
  groupId, groupName, target, onClose, onDone, onRefused,
}: {
  groupId: string;
  groupName: string;
  target: HistoryItemView | null;
  onClose: () => void;
  /** The server took the price back and answered like the GET. */
  onDone: (prices: GroupPrices) => void;
  onRefused: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  // S-Y3: the window reads the check when it opens - the block «Появится долг» (a refund the plan made legal) decides the words and the button
  const check = usePriceCancelCheck(target ? `${groupId}|${target.id}` : null, (signal) => orgApi.cancelGroupPrice(groupId, target!.id, { dryRun: true, signal }));
  const { gate } = check;

  useEffect(() => {
    setBusy(false);
    setError(null);
    setRefused(false);
  }, [target?.id]);

  const submit = async () => {
    if (!target || busy || refused || !check.ready) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await orgApi.cancelGroupPrice(groupId, target.id, { confirmDebts: gate.body.confirmDebts }));
      onClose();
    } catch (cause) {
      if (gate.take(cause)) { /* the list of debts changed: the fresh block stands in the window, nothing is closed */ }
      else if (isCancelRefused(cause)) {
        setRefused(true);
        setError(cause instanceof Error ? cause.message : "Цену нельзя отменить");
        onRefused();
      } else {
        setError(cause instanceof Error ? cause.message : "Не удалось отменить цену");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={target !== null}
      title="Отменить запланированную цену?"
      description={groupName}
      onClose={onClose}
      busy={busy}
      size="sm"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={<ConfirmFooter primary={refused || check.refusedWords !== null ? null : gate.label("Отменить цену")} onPrimary={() => void submit()} busy={busy} disabled={!check.ready || check.needsRight !== null} onCancel={onClose} cancelLabel={refused || check.refusedWords !== null ? "Закрыть" : "Не отменять"} testId="group-price-cancel-confirm" />}
    >
      <div className="space-y-3 pb-2">
        {target && <p className="text-sm font-medium text-slate-800">{target.amount} · {target.since}</p>}
        {check.calm && <p className="text-sm text-slate-600" data-testid="group-price-cancel-calm">До этого дня остаётся прежняя цена. Отмена останется в истории.</p>}
        {check.needsRight !== null ? <IssuedRefusal message={check.needsRight} /> : check.refusedWords !== null ? <p role="alert" data-testid="group-price-cancel-refused" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{check.refusedWords}</p> : <>
          <MoneyEffectsBlock preview={check.preview} onRetry={check.retry} failedText={PROBE_FAILED_TEXT} bare />
          <IssuedDebtSection block={gate.issued} changedMessage={gate.changedMessage} unreadable={gate.unreadable} />
        </>}
        {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
      </div>
    </Modal>
  );
}
