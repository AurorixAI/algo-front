"use client";

import { useEffect, useMemo, useState } from "react";
import { orgApi } from "@/lib/api";
import { formatBusinessDate } from "@/lib/business-time";
import { formatMoney, formatMoneyInput, parseMoneyInput, reformatMoneyTyping, REASON_MAX, type MembershipPaymentRow, type RefundCreated } from "@/lib/payments";
import { keptLinesOf } from "@/lib/refund-kept";
import { balanceChangeOf, buildRefundPayload, METHODS, payError, refundPreviewText, validateRefund, type RefundFormValues } from "@/lib/payments-ledger";
import { useDialogAction } from "@/lib/use-dialog-action";
import { useDialogKey } from "@/lib/use-dialog-key";
import { isWideScreen } from "@/lib/wide-screen";
import { BalanceChangedNotice } from "@/components/money/balance-changed-notice";
import { DialogError } from "@/components/money/dialog-error";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { ReasonField, reasonFieldError } from "@/components/money/reason-field";
import { LessonsStartRefundWarning } from "@/components/groups/lessons-start-line";
import { Modal } from "@/components/ui/modal";
import { SegmentedControl } from "@/components/ui/radio";

const FIELD = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10";
const LABEL = "mb-1 block text-xs font-semibold text-slate-600";

export const REFUND_ACTION_LABEL = "Вернуть аванс";
/** PAY-TAILS Б2.2: the button of a row of a CLOSED membership with an advance (frames 2, 4, 23); it opens this same window. */
export const REFUND_ROW_LABEL = "Вернуть";
/** PAY-TAILS frame 2a: the window is «Вернуть деньги» (the money of a student who left is given back), its button «Вернуть 37 000 сум»; the item of the «⋯» of an open membership stays «Вернуть аванс». */
export const REFUND_WINDOW_TITLE = "Вернуть деньги";

/**
 * «Вернуть аванс» (the student leaves): a record of a refund up to the part of the advance that can be given back.  The payments stay; the statement shows the refund.
 * Money-1 V: the reason and the method are the person's (no default, no «other»); the window sends the sum it SHOWED (`expected_refundable`) and one `Idempotency-Key` for the whole opening;
 * a 409 `BALANCE_CHANGED` says «было … сейчас …» and goes on with the new number; a `DUPLICATE_REFUND` is a success.
 */
export function RefundDialog({
  row, studentName, onClose, onDone, onDuplicate,
}: {
  row: MembershipPaymentRow | null;
  studentName: string;
  onClose: () => void;
  onDone: (result: RefundCreated) => void;
  /** The same intention was already written (the same key): the window closes, the caller reads the data again. */
  onDuplicate?: () => void;
}) {
  const [fresh, setFresh] = useState<{ refundable: number; advance: number | null } | null>(null);
  // ALGO-72 Б2: the limit is `refundable` of the row (what the server lets go now); a row without it (an older server) is limited by the advance, as before
  const advanceNow = fresh?.advance ?? Math.max(0, Math.round(row?.advance ?? 0));
  const rowRefundable = Math.max(0, Math.round(row?.refundable ?? row?.advance ?? 0));
  const refundable = fresh?.refundable ?? rowRefundable;
  const today = useMemo(() => formatBusinessDate(), [row?.membership_id]); // eslint-disable-line react-hooks/exhaustive-deps
  const [values, setValues] = useState<RefundFormValues>({ amount: "", method: null, reason: "" });
  const [touched, setTouched] = useState(false);
  const [lowered, setLowered] = useState<string | null>(null);
  const { busy, error, setError, closed, run } = useDialogAction(row?.membership_id ?? null);
  const key = useDialogKey(row?.membership_id ?? null);

  useEffect(() => {
    setFresh(null);
    setValues({ amount: formatMoneyInput(Math.max(0, Math.round(row?.refundable ?? row?.advance ?? 0))), method: null, reason: "" });
    setTouched(false);
    setLowered(null);
  }, [row?.membership_id]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = balanceChangeOf(error, "refundable");
  const patch = (next: Partial<RefundFormValues>) => { if (!change) setError(null); setLowered(null); setValues((previous) => ({ ...previous, ...next })); };
  const refundAmount = parseMoneyInput(values.amount);
  // the sum changed under the window: the person goes on with the new one first («Продолжить с …»)
  // while the notice stands, the window shows the FRESH sum at once (the warning below says the same: no second hint in the footer)
  const shown = change ? change.fresh : refundable;
  const problem = row ? validateRefund(values, refundable) : null;
  const failure = payError(error);
  // S-W W3: the server refused the sum and named the most it lets go (`REFUND_EXCEEDS_ADVANCE`, `refundable`): that number is the limit of the window from now on (as after a 409) and the words of the row stop speaking
  useEffect(() => {
    const refused = payError(error);
    if (refused.kind === "refund_exceeds" && refused.refundable !== null) setFresh({ refundable: Math.max(0, Math.round(refused.refundable)), advance: refused.advance ?? null });
  }, [error]); // eslint-disable-line react-hooks/exhaustive-deps
  // Money-2 T8: the server said there is nothing to give back from this stay (the advance went to another group; its sentence names the group): the same press cannot succeed, the sentence stays alone
  const nothingHere = failure.kind === "refund_exceeds" && failure.refundable === 0;
  // S-Y5 (owner 15.12): a student on a pause - three lines of the server's numbers (what is on the account / what the lessons after the pause still hold / what can go back); a sum the 409 or a refusal replaced is not explained by the old numbers
  const kept = fresh === null && !change ? keptLinesOf(row, refundable) : null;
  // nothing can go back (the window was opened on `refundable` 0): there is no sum, method or reason to ask - the words of the server and the way out («Отмена») are the whole window
  const nothingToAsk = refundable <= 0 && !change && failure.kind !== "refund_exceeds";
  // S-Y5: at zero with the three lines there is nothing to press - no fields and no button of the refund, the way out is «Отмена»
  const noRefund = nothingToAsk && kept !== null;
  // the sentence of the server stands ONCE (LESSONS 145): while it is on the screen the off button names nothing again - not the refusal of the server, not «Возвращать нечего» under the words of the row
  const refusedNow = failure.kind === "refund_exceeds";
  const sayWhy = refusedNow || (kept !== null && refundable <= 0) ? null : problem;
  const blocker = problem !== null ? sayWhy ?? "" : (change || nothingHere ? "" : null);

  const continueWith = (next: number, advance: number | null) => {
    setFresh({ refundable: next, advance });
    setError(null);
    // «Продолжить с N» puts N into the field - up or down (walk of stage, Д1): the button promised that sum
    const typed = parseMoneyInput(values.amount);
    if (typed !== next) {
      setValues((previous) => ({ ...previous, amount: formatMoneyInput(next) }));
      setLowered(typed !== null && typed < next ? `Сумма изменена на ${formatMoney(next)}` : `Сумма уменьшена до ${formatMoney(next)}`);
    }
  };

  const submit = async () => {
    if (!row) return;
    setTouched(true);
    if (validateRefund(values, refundable)) return;
    let created: RefundCreated | null = null;
    let duplicate = false;
    const ok = await run(async () => {
      try {
        created = await orgApi.createRefund(row.membership_id, buildRefundPayload(values, today, refundable), key());
      } catch (cause) {
        if (payError(cause).kind === "duplicate_refund") { duplicate = true; return; }
        throw cause;
      }
    });
    if (!ok) return;
    if (created) onDone(created);
    else if (duplicate) onDuplicate?.();
    onClose();
  };

  return (
    <Modal
      open={row !== null}
      title={REFUND_WINDOW_TITLE}
      description={row ? `${studentName} · ${row.group_name}` : undefined}
      onClose={onClose}
      busy={busy}
      // S-W W4: on a phone the sum does not take the focus (the keyboard would cover «Можно вернуть» and the words); on a wide screen the window puts it in the first field, as before
      initialFocus={isWideScreen() ? "first" : "dialog"}
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={(
        // UX pack №22 / rule 3: the main button names the action and the sum; off - with the line «почему»
        <ConfirmFooter primary={noRefund ? null : `${REFUND_ROW_LABEL}${refundAmount !== null && refundAmount > 0 ? ` ${formatMoney(refundAmount)}` : ""}`} submitFor="refund-form" busy={busy} disabled={blocker !== null} why={sayWhy} whyId="refund-why" onCancel={onClose} testId="refund-submit" />
      )}
    >
      <form id="refund-form" onSubmit={(event) => { event.preventDefault(); void submit(); }} className="space-y-4 pb-2" noValidate>
        {kept ? (
          // S-Y5 (decision of the owner 15.12): the three lines of the server's numbers; the last one IS the limit of the field and is not said again above it
          <div className="space-y-1 text-sm text-slate-700" data-testid="refund-kept">
            <p data-testid="refund-account">{kept.account}</p>
            <p data-testid="refund-kept-line">{kept.kept}</p>
            <p>{kept.refundableLabel} <span className="font-semibold tabular-nums text-slate-900" data-testid="refund-refundable">{formatMoney(shown)}</span>{kept.zeroNote ? <>. <span data-testid="refund-zero-note">{kept.zeroNote}</span></> : null}</p>
          </div>
        ) : (
          <p className="text-sm text-slate-700">
            Можно вернуть: <span className="font-semibold tabular-nums text-slate-900" data-testid="refund-refundable">{formatMoney(shown)}</span>
          </p>
        )}

        {row && <LessonsStartRefundWarning groupId={row.group_id} />}

        {!nothingToAsk && <>
          <div>
            <label htmlFor="refund-amount" className={LABEL}>Сумма возврата</label>
            <div className="relative">
              <input
                id="refund-amount"
                value={values.amount}
                onChange={(event) => patch({ amount: reformatMoneyTyping(event.target.value) })}
                inputMode="numeric"
                autoComplete="off"
                disabled={busy}
                className={`${FIELD} pr-12`}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500">сум</span>
            </div>
            {(!kept || lowered) && <p aria-live="polite" className="mt-1 min-h-[1rem] text-xs text-slate-500">{lowered ?? (kept ? "" : refundPreviewText(values, shown, change ? failure.advance ?? advanceNow : advanceNow))}</p>}
          </div>

          <div>
            <span id="refund-method-label" className={LABEL}>Способ возврата</span>
            {/* re-audit С7: the same control as the payment and the payout; nothing is chosen for the person */}
            <SegmentedControl ariaLabelledBy="refund-method-label" testId="refund-methods" value={values.method} onChange={(next) => patch({ method: next })} options={METHODS.map((method) => ({ value: method.key, label: method.label }))} className={METHODS.length === 6 ? "grid-cols-3" : "grid-cols-2 sm:grid-cols-4"} buttonClassName="max-sm:min-h-11" />
          </div>

          <ReasonField
            id="refund-reason"
            value={values.reason}
            onChange={(next) => patch({ reason: next })}
            required
            error={failure.kind === "reason_required" ? failure.message : reasonFieldError(values.reason, touched)}
            onBlur={() => setTouched(values.reason.length > 0)}
            maxLength={REASON_MAX}
            rows={2}
            placeholder="Например: ученик ушёл"
            hint="Оплаты остаются в истории, в выписке появится запись о возврате. Возврат можно отменить."
          />
        </>}

        {change
          ? <BalanceChangedNotice message={change.message} fresh={change.fresh} emptyText="Возвращать нечего" onContinue={() => continueWith(change.fresh, failure.advance)} onClose={onClose} />
          : failure.kind !== "reason_required" && <DialogError error={error} closed={closed} text={(cause) => payError(cause, "Не удалось оформить возврат").message} onReopened={() => setError(null)} />}
      </form>
    </Modal>
  );
}
