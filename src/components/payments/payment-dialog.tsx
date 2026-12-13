"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Plus } from "lucide-react";
import { orgApi } from "@/lib/api";
import { formatBusinessDate } from "@/lib/business-time";
import {
  formatMoney,
  formatMoneyInput,
  isIsoDate,
  NOTE_MAX,
  reformatMoneyTyping,
  REASON_MAX,
  type PaymentOut,
  type PaymentPreview,
  type PaymentSaveResult,
  type PaymentWarning,
  type SeenNumbers,
} from "@/lib/payments";
import {
  balanceChangeOf,
  buildPaymentPayload,
  dueBlock,
  alreadyVoidedText,
  payError,
  paymentFormFrom,
  previewAmount,
  priceMissing,
  PRICE_NOT_SET_TEXT,
  savedPaymentDetails,
  validatePaymentForm,
  warningsAfterSave,
  type PaymentFormValues,
} from "@/lib/payments-ledger";
import { ReasonField, reasonFieldError } from "@/components/money/reason-field";
import { Notice } from "@/components/ui/notice";
import { Button } from "@/components/ui/button";
import { StaleNotice } from "@/components/money/stale-notice";
import { PaymentRepeatedNote } from "./payment-repeated-note";
import { newIdempotencyKey } from "@/lib/idempotency-key";
import {
  methodChoices,
  payBlocker,
  payButtonLabel,
  planView,
  PLAN_EMPTY_HINT,
  REPLACE_FILES_NOTE,
  REPLACE_HISTORY_NOTE,
  replaceChangeLine,
  PLAN_LOADING_TEXT,
  type PlanView,
} from "@/lib/payment-plan";
import { isLeftDebtOnly, LEFT_DEBT_ONLY_TEXT, leftCapApplies, leftPaymentProblem } from "@/lib/payments-logica";
import { previewKey, usePaymentPreview } from "@/lib/use-payment-preview";
import { useStaleRefresh } from "@/lib/use-stale-refresh";
import { useReplaceEffects } from "@/lib/use-replace-effects";
import { MoneyEffectsBlock } from "@/components/money/money-effects-block";
import { IssuedDebtSection } from "@/components/money/issued-debt-block";
import { useIssuedGate } from "@/lib/use-issued-gate";
import { EFFECTS_TITLE } from "@/lib/money-effects";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { groupPriceHref } from "@/lib/group-price";
import { duplicateNotice, PAYMENT_WORDS, rememberFirstSend, type DuplicateNotice, type FirstSend } from "@/lib/send-attempt";
import { PlanSplitRows } from "@/components/payments/plan-split";
import { Modal } from "@/components/ui/modal";
import { StatusChip } from "@/components/ui/chip";
import { PAY_STATE_TONE } from "@/lib/pay-state";
import { DateInput } from "@/components/ui/date-input";
import { SegmentedControl } from "@/components/ui/radio";
import { RecalcNote } from "./recalc-note";

export type PaymentFormKind = "create" | "replace";

/** What a correction starts from (the statement knows no more than this about a payment). */
export type EditablePayment = Pick<PaymentOut, "id" | "amount" | "paid_on" | "note"> & Partial<Pick<PaymentOut, "method" | "files">>;

/** What the dialog needs to know about the membership it pays for. */
export interface PaymentFormMembership {
  membership_id: string;
  /** With `groupsBasePath`: «задать цену группы» leads to the group when it has no price. */
  group_id?: string;
  student_name: string;
  group_name: string;
}

interface PaymentDialogProps {
  open: boolean;
  kind: PaymentFormKind;
  membership: PaymentFormMembership | null;
  /** The payment being corrected (kind «replace»). */
  payment?: EditablePayment | null;
  /** `/owner/groups` or `/admin/groups`. */
  groupsBasePath?: string;
  onClose: () => void;
  /** Called right after the server accepted the payment (the list refreshes behind the dialog). */
  onSaved: (result: PaymentSaveResult) => void;
  /** The server already has this payment (a repeated send): the caller refreshes and tells so. */
  onDuplicate?: (notice: DuplicateNotice) => void;
  /** Money-1 V: `ALREADY_VOIDED` (the window said who and when) and ALGO-82: `BALANCE_CHANGED` (the window asks its calculation again and keeps the sentence of the server) - the caller reads its data again, `fresh`. */
  onStale?: () => void;
}

const NO_CALCULATION_TEXT = "Нет расчёта — посчитайте ещё раз";
const CALCULATING_TEXT = "Считаем…";
const CALC_RETRY_LABEL = "Посчитать ещё раз";
const FIELD = "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10";
const LABEL = "mb-1 block text-xs font-semibold text-slate-600";

// frame 14 / 15Б.2: the title is the word of the button that opens it («Внести оплату»)
const TITLE: Record<PaymentFormKind, string> = {
  create: "Внести оплату",
  replace: "Исправить оплату",
};

function emptyValues(): PaymentFormValues {
  return { amount: "", paidOn: "", method: null, note: "", reason: "" };
}

/**
 * «Внести оплату»: the amount is the only thing to decide, so it comes first.  Under it the quick amounts carry what is
 * due («Погасить долг · 592 000 сум», «Долг + октябрь · 1 142 000 сум»); below, ONE block «Что изменится» (UX pack L3) says in the
 * future tense where the money will go (nothing is saved yet): «Долг ученика» - one plain sentence, then a quiet line per period - and, when the pay of the teachers moves, «Зарплата за …».  The
 * numbers are the server's live calculation (`payments/preview`); `lib/payment-plan.ts` only words them.  The method is
 * required (the till by method must reconcile) and NOTHING is preselected (Money-1 V5).
 */
export function PaymentDialog({ open, kind, membership, payment, groupsBasePath, onClose, onSaved, onDuplicate, onStale }: PaymentDialogProps) {
  // The business date at the moment the dialog opens (Tashkent, never the browser's zone).
  const today = useMemo(() => formatBusinessDate(), [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const [values, setValues] = useState<PaymentFormValues>(emptyValues);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);   // a ref holds a double press at once (LESSONS 27/104), `busy` only paints
  const [error, setError] = useState<string | null>(null);
  const [touchedReason, setTouchedReason] = useState(false);
  const [voidedNote, setVoidedNote] = useState<string | null>(null);
  const [reasonServerError, setReasonServerError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ warnings: PaymentWarning[]; details: string[] } | null>(null);
  const [commentOpen, setCommentOpen] = useState(false);
  const amountTouched = useRef(false);
  const amountInput = useRef<HTMLInputElement | null>(null);
  const noteInput = useRef<HTMLTextAreaElement | null>(null);
  const idempotencyKey = useRef(newIdempotencyKey());
  const firstSend = useRef<FirstSend | null>(null); // what the first send of this opening carried (R3: the KEY never changes, only the text of a 409 does)
  const immediate = useRef(false);
  const stale = useStaleRefresh(immediate);       // ALGO-82: the refusal «сумма изменилась» of a write

  useEffect(() => {
    if (!open || !membership) { setReady(false); return; }
    const start = kind === "replace" && payment
      ? paymentFormFrom(payment)
      : { amount: "", paidOn: today, method: null, note: "", reason: "" };
    setValues(start);
    setCommentOpen(start.note.trim().length > 0);
    amountTouched.current = kind === "replace";
    stale.reset();
    idempotencyKey.current = newIdempotencyKey(); firstSend.current = null;
    setBusy(false);
    sending.current = false;
    setError(null);
    setTouchedReason(false);
    setVoidedNote(null);
    setReasonServerError(null);
    setSaved(null);
    setReady(true);
    // The dialog restarts only when it is opened for another membership or payment.
  }, [open, kind, membership?.membership_id, payment?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const amountNow = previewAmount(values.amount);
  const paidOnOk = isIsoDate(values.paidOn) && values.paidOn <= today;
  const query = useMemo(() => {
    if (!open || !ready || !membership) return null;
    return {
      ...(amountNow !== null ? { amount: amountNow } : {}),
      ...(paidOnOk ? { paid_on: values.paidOn } : {}),
      ...(kind === "replace" && payment ? { replace_payment_id: payment.id } : {}),
    };
  }, [open, ready, membership, amountNow, paidOnOk, values.paidOn, kind, payment]);
  const key = previewKey(query);

  const replace = useReplaceEffects({ payment: kind === "replace" ? payment ?? null : null, active: open && ready, values, today });
  // LEDGER-FREEZE Б1: a correction asks the dry run (`issued` of its answer); a new payment has none - its block comes with a 409 and the person confirms it
  const gate = useIssuedGate(replace.draft, replace.preview.status === "ready" ? replace.preview.answer : null);
  const state = usePaymentPreview({
    enabled: open && ready && Boolean(membership),
    membershipId: membership?.membership_id ?? null,
    query,
    immediate,
    reload: stale.reload,
    // The amount starts as everything that is due; a field the user has touched is never overwritten.
    onPreview: (answer: PaymentPreview) => {
      const again = kind === "create" ? stale.answered() : null;      // after a refusal the amount the window put in is replaced by the new one, the amount the person typed stays
      if (again) { if (again === "replace") { immediate.current = true; setValues((previous) => ({ ...previous, amount: answer.suggested_amount > 0 ? formatMoneyInput(answer.suggested_amount) : "" })); } return; }
      if (amountTouched.current || kind !== "create" || answer.suggested_amount <= 0) return;
      amountTouched.current = true;
      immediate.current = true;
      setValues((previous) => (previous.amount ? previous : { ...previous, amount: formatMoneyInput(answer.suggested_amount) }));
      // The first digit typed replaces the suggestion instead of being glued to it.
      setTimeout(() => { if (amountInput.current && document.activeElement === amountInput.current) amountInput.current.select(); }, 0);
    },
  });

  if (!membership) return null;

  const latest = state.preview;
  const fresh = latest && state.previewKey === key ? latest : null;
  const due = dueBlock(latest);
  // S-5: a student who has left (or an archived one) pays at most his debt; the server says so with `left_debt_only` and refuses more.
  const leftOnly = isLeftDebtOnly(latest) && leftCapApplies({ kind, original: payment ?? null, amount: amountNow, paidOn: values.paidOn });      // Р-13: the method alone of a correction takes no money
  const leftDebt = due?.unpaid ?? 0;
  const leftCeiling = kind === "replace" ? latest?.suggested_amount ?? 0 : leftDebt; const leftWords = latest?.warnings.find((warning) => warning.code === "left_debt_only")?.message ?? null;      // К1 круг 3: the server's own sentence, once (the plan does not repeat it)
  const leftProblem = kind === "create" && leftOnly && due !== null ? leftPaymentProblem(amountNow, leftDebt) : null;      // G3M С1: a correction has no text of its own - its ceiling is the server's (`suggested_amount`), the refusal comes in its words
  const plan = amountNow !== null ? planView(fresh, amountNow) : null;
  const calculating = amountNow !== null && !fresh && !state.error;
  const priceNote = due !== null && due.unpaid === 0 && priceMissing(latest) ? PRICE_NOT_SET_TEXT : null;
  const blocker = payBlocker(values, today, leftProblem, kind) ?? replace.why;
  // ALGO-82: a new payment is sent with the numbers its calculation showed; without it (not yet, an error, «сервер занят») there is nothing to check against - the button is off
  const seen: SeenNumbers | null = kind === "create" && due !== null ? { expected_unpaid: due.unpaid, expected_advance: due.advance } : null;
  const noCalculation = kind === "create" && (seen === null || state.error !== null || (stale.words !== null && state.loading));
  // 15.9 (LESSONS 260): a button that is off says why in words and the way out is in the block of the calculation («Посчитать ещё раз»)
  const calculationWhy = state.refused ? state.error : noCalculation ? (state.error !== null && !state.loading ? NO_CALCULATION_TEXT : CALCULATING_TEXT) : null;
  const methods = methodChoices(kind === "replace" && payment ? paymentFormFrom(payment).method : null);

  const patch = (next: Partial<PaymentFormValues>) => {
    setError(null);
    setReasonServerError(null);
    setValues((previous) => ({ ...previous, ...next }));
  };
  const setAmount = (amount: number) => {
    amountTouched.current = true;
    stale.person();
    patch({ amount: formatMoneyInput(amount) });
  };

  const submit = async () => {
    if (sending.current || saved || replace.why || noCalculation) return;
    const problem = validatePaymentForm(values, today, kind === "replace") ?? leftProblem;
    if (problem) { if (kind === "replace" && reasonFieldError(values.reason, true)) setTouchedReason(true); else setError(problem); return; }
    sending.current = true;
    setBusy(true);
    setError(null);
    stale.clear();
    let signature = "";
    try {
      const body = buildPaymentPayload(values);
      const reason = values.reason.trim();
      signature = JSON.stringify([body, reason]);
      rememberFirstSend(firstSend, signature, body.amount);
      const result = kind === "replace" && payment
        ? await orgApi.replacePayment(payment.id, { ...body, reason, ...gate.body }, idempotencyKey.current)
        : await orgApi.createPayment(membership.membership_id, { ...body, ...gate.body, ...seen }, idempotencyKey.current);
      const withWords: PaymentSaveResult = { ...result, after_text: fresh?.result?.after_text || null };
      onSaved(withWords);
      const after = warningsAfterSave(result.warnings);
      if (after.length > 0) setSaved({ warnings: after, details: savedPaymentDetails(result.allocation, withWords.after_text) });
      else onClose();
    } catch (cause) {
      const failure = payError(cause, "Не удалось сохранить оплату");
      const changed = kind === "create" ? balanceChangeOf(cause, "debt", true) : null;
      if (changed) {
        firstSend.current = null;               // the refusal wrote nothing: the memory of the «first send» goes too (LESSONS 260 п.2)
        stale.refused(changed.message);        // the window asks its calculation again (the same key goes on), the sentence of the server stays above, the list behind is read again
        onStale?.();
      } else if (gate.take(cause)) {
        firstSend.current = null;               // nothing was written under this try (LESSONS 260 п.2)
        // LEDGER-FREEZE Б1: the list of debts changed / was not confirmed: the fresh block stands in the window; the same key goes again (the refused write was rolled back: nothing is remembered under it, LESSONS 85)
      } else if (failure.kind === "duplicate") {
        // The first send did arrive: nothing is entered twice; a CHANGED body is told what was recorded (R3)
        onDuplicate?.(duplicateNotice(firstSend.current, signature, formatMoney, PAYMENT_WORDS));
        onClose();
      } else if (failure.kind === "reason_required") {
        firstSend.current = null;               // the refusal wrote nothing: the memory of the «first send» goes (LESSONS 260 п.2)
        setReasonServerError(failure.message);
      } else if (failure.kind === "already_voided") {
        firstSend.current = null;               // nothing was written under this try (LESSONS 260 п.2)
        // somebody cancelled or corrected it first: said with who and when; the page reads its data again
        setVoidedNote(alreadyVoidedText(cause) ?? failure.message);
      } else {
        setError(failure.message);
      }
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={TITLE[kind]}
      description={`${membership.student_name} · ${membership.group_name}`}
      notice={stale.words !== null && !saved ? <StaleNotice detail={stale.words} /> : undefined}
      onClose={onClose}
      busy={busy}
      size="md"
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={voidedNote !== null ? (
        <ConfirmFooter primary={null} cancelLabel="Понятно" onCancel={() => { onStale?.(); onClose(); }} />
      ) : saved ? (
        <ConfirmFooter primary="Готово" onPrimary={onClose} testId="payment-done" />
      ) : (
        <ConfirmFooter
          primary={gate.label(payButtonLabel(kind, amountNow))}
          submitFor="payment-form"
          disabled={blocker !== null || state.refused || noCalculation}
          busy={busy}
          why={blocker ?? calculationWhy}
          whyId="payment-blocker"
          whyStrong
          onCancel={onClose}
        />
      )}
    >
      {saved ? (
        <div className="space-y-3 pb-2">
          <p className="text-sm font-medium text-slate-800">Оплата сохранена.</p>
          {saved.details.length > 0 && (
            <ul className="space-y-0.5 text-sm text-slate-600">
              {saved.details.map((line) => <li key={line}>{line}</li>)}
            </ul>
          )}
          <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-xs text-amber-900">
            <p className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
              Обратите внимание
            </p>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
              {saved.warnings.map((warning, index) => <li key={`${warning.code}-${index}`}>{warning.message}</li>)}
            </ul>
          </div>
        </div>
      ) : (
        <form
          id="payment-form"
          onSubmit={(event) => { event.preventDefault(); void submit(); }}
          className="space-y-5 pb-2"
          noValidate
        >
          {/* UX pack №13: «Исправить оплату» starts with what is now and what it will be, then ONE sentence about the history - over the fields */}
          {kind === "replace" && payment && <ReplaceHead payment={payment} values={values} />}

          {/* 1. The amount, and the quick amounts that say what is due */}
          <div>
            {/* what the student owes TODAY, both sums, named by the term in the server's words: «К оплате 231 000 сум · до 24.11» / «Долг 600 000 сум · просрочено 45 дней» (frame 14) */}
            {kind === "create" && due !== null && due.states.length > 0 && (
              <div data-testid="payment-due" className="mb-3 space-y-1.5 rounded-xl bg-slate-50 px-3.5 py-2.5">
                {due.states.map((state) => (
                  <p key={state.key} data-testid={`payment-due-${state.key}`} className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <StatusChip tone={PAY_STATE_TONE[state.tone === "due" ? "to_pay" : "debt"]} className="tabular-nums">{state.text}</StatusChip>
                    {state.sub && <span className="text-xs text-slate-600">{state.sub}</span>}
                  </p>
                ))}
              </div>
            )}
            <label htmlFor="payment-amount" className={LABEL}>Сумма</label>
            <div className="relative">
              <input
                id="payment-amount"
                ref={amountInput}
                value={values.amount}
                onChange={(event) => { amountTouched.current = true; stale.person(); patch({ amount: reformatMoneyTyping(event.target.value) }); }}
                inputMode="numeric"
                autoComplete="off"
                placeholder="0"
                autoFocus
                aria-describedby="payment-calc"
                className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-4 pr-16 text-2xl font-semibold tabular-nums text-slate-900 outline-none placeholder:text-slate-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-500/10"
              />
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-500">сум</span>
            </div>
            {priceNote && (
              <p className="mt-2.5 text-xs text-slate-600" data-testid="payment-price-note">
                <span className="font-medium text-amber-800">{priceNote}</span>
                {groupsBasePath && membership.group_id && (
                  <>
                    {" · "}
                    <Link href={groupPriceHref(groupsBasePath, membership.group_id)} className="font-semibold text-primary-700 hover:underline">задать цену группы</Link>
                  </>
                )}
              </p>
            )}
            {leftOnly && (kind === "replace" ? !replace.refused && !(amountNow !== null && amountNow > leftCeiling) && leftWords !== null && <p className="mt-2.5 text-xs text-slate-600" data-testid="left-debt-only">{leftWords}</p> : (
              <p role="note" className="mt-2.5 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900" data-testid="left-debt-only">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                <span>{LEFT_DEBT_ONLY_TEXT}{leftCeiling > 0 ? `: не больше ${formatMoney(leftCeiling)}` : kind === "create" ? "; долга нет — принимать нечего" : ""}</span>
              </p>
            ))}
          </div>

          {/* 2. What saving will do to the STUDENT (UX pack §5.1): a table - the name on the left, the number on the right; the server's live calculation, future tense */}
          {!replace.refused && <section aria-label={EFFECTS_TITLE} id="payment-calc" aria-live="polite" data-testid="payment-calc" className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3">
            <h3 className="text-xs font-semibold text-slate-600" data-testid="payment-calc-title">{plan?.split?.title ?? EFFECTS_TITLE}</h3>
            <div className="mt-2">
              {state.error ? (
                <div role="alert" className="space-y-1.5">
                  <p className="text-xs font-medium text-amber-900">{state.error}</p>
                  {!state.refused && <Button type="button" data-testid="payment-calc-retry" onClick={state.retry} variant="secondary" size="sm">{CALC_RETRY_LABEL}</Button>}
                </div>
              ) : amountNow === null ? (
                <p className="text-sm text-slate-600" data-testid="payment-plan-hint">{PLAN_EMPTY_HINT}</p>
              ) : plan ? (
                <PlanBlock plan={plan} loading={state.loading} />
              ) : calculating || state.loading ? (
                <PlanSkeleton />
              ) : null}
            </div>
            <RecalcNote lines={latest?.recalc} />
            {replace.draft !== null && <MoneyEffectsBlock preview={replace.preview} onRetry={replace.retry} serverText bare className="mt-2" />}
          </section>}
          {!replace.refused && <IssuedDebtSection block={gate.issued} changedMessage={gate.changedMessage} />}

          {/* 3. Method (its own full-width row: all five on one line; on a phone 3 + 2 of equal width) and, on the next row, the date */}
          <div>
            <span id="payment-method-label" className={LABEL}>Способ оплаты</span>
            <SegmentedControl
              ariaLabelledBy="payment-method-label"
              testId="payment-methods"
              value={values.method}
              onChange={(key) => patch({ method: key })}
              options={methods.map((method) => ({ value: method.key, label: method.label }))}
              className={methods.length === 6 ? "grid-cols-3" : "grid-cols-3 sm:grid-cols-5"}
              buttonClassName="max-sm:min-h-11"
            />
          </div>
          <div className="sm:w-44">
            <label htmlFor="payment-paid-on" className={LABEL}>Дата оплаты</label>
            <DateInput
              id="payment-paid-on"
              value={values.paidOn}
              max={today}
              onChange={(next) => patch({ paidOn: next })}
              className={FIELD}
            />
          </div>

          {/* 4. A comment, only when wanted.  re-audit С9: a correction has ONE free text, the reason of the correction; the comment stays with the payment it was written for */}
          {kind === "replace" ? null : commentOpen || values.note ? (
            <div>
              <label htmlFor="payment-note" className={LABEL}>Комментарий</label>
              <textarea
                id="payment-note"
                ref={noteInput}
                value={values.note}
                onChange={(event) => patch({ note: event.target.value })}
                maxLength={NOTE_MAX}
                rows={2}
                className={`${FIELD} resize-none`}
              />
            </div>
          ) : (
            <button
              type="button"
              onClick={() => { setCommentOpen(true); setTimeout(() => noteInput.current?.focus(), 0); }}
              className="-mt-2 flex min-h-10 items-center gap-1 text-xs font-semibold text-primary-700 hover:underline"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              Комментарий
            </button>
          )}

          {kind === "replace" && (
            <ReasonField
              id="payment-reason"
              label="Причина исправления"
              value={values.reason}
              onChange={(next) => patch({ reason: next })}
              required
              error={reasonServerError ?? reasonFieldError(values.reason, touchedReason)}
              onBlur={() => setTouchedReason(values.reason.length > 0)}
              maxLength={REASON_MAX}
              rows={2}
              placeholder="Например: ошибся в сумме"
            />
          )}

          {voidedNote !== null && <Notice variant="info" compact testId="already-voided">{voidedNote}</Notice>}

          {leftProblem && !error && amountNow !== null && (
            <p role="alert" className="text-xs font-medium text-rose-700">{leftProblem}</p>
          )}
          {error && error !== state.error && <Notice variant="error" compact>{error}</Notice>}
        </form>
      )}
    </Modal>
  );
}

/** The head of the window «Исправить оплату» (UX pack №13): «Было: 400 000 сум · 05.11 · наличные → станет: 200 000 сум» and the sentence about the history. */
export function ReplaceHead({ payment, values }: { payment: EditablePayment; values: PaymentFormValues }) {
  const line = replaceChangeLine(payment, values);
  return (
    <div className="-mt-1 space-y-1.5" data-testid="payment-replace-head">
      <p className="flex flex-wrap items-baseline gap-x-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900" data-testid="payment-replace-change">
        <span className="tabular-nums">{line.was}</span>{" "}
        <span className="font-semibold tabular-nums"><span aria-hidden="true" className="font-normal text-slate-500">→</span> {line.becomes}</span>
      </p>
      <p className="text-xs text-slate-600" data-testid="payment-replace-note">{REPLACE_HISTORY_NOTE}</p>
      {(payment.files?.length ?? 0) > 0 && <p className="text-xs text-slate-600" data-testid="payment-replace-files">{REPLACE_FILES_NOTE}</p>}
    </div>
  );
}

/** The student's part of «Что изменится» as a table (UX pack §5.1): «Погасит долг за сентябрь · 400 000 сум», «Останется долг · 800 000 сум» (strong), «из них за прошлые месяцы» (muted). */
export function PlanBlock({ plan, loading = false }: { plan: PlanView; loading?: boolean }) {
  return (
    <div className={`space-y-2 transition-opacity ${loading ? "opacity-60" : ""}`} data-testid="payment-plan">
      {plan.sentence && <p className="text-sm font-medium text-slate-900" data-testid="payment-plan-sentence">{plan.sentence}</p>}
      {plan.split && <PlanSplitRows split={plan.split} />}
      {plan.lessons && <p className="text-xs text-slate-600">{plan.lessons}</p>}
      {plan.priceAhead.length > 0 && (
        <div role="note" className="flex gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          <p>{plan.priceAhead.join(" ")}</p>
        </div>
      )}
      {plan.repeated && <PaymentRepeatedNote text={plan.repeated} />}
      {plan.warnings.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-4 text-xs text-amber-900">
          {plan.warnings.map((message) => <li key={message}>{message}</li>)}
        </ul>
      )}
    </div>
  );
}

/** The rows of the table while the calculation is on its way: grey bars of the same size (no jump). */
function PlanSkeleton() {
  return (
    <div role="status" aria-busy="true" data-testid="payment-plan-skeleton" className="space-y-1.5"><span className="sr-only">{PLAN_LOADING_TEXT}</span>
      <div className="h-3.5 w-3/4 animate-pulse rounded bg-slate-200" /><div className="h-3.5 w-2/3 animate-pulse rounded bg-slate-200" /><div className="h-3.5 w-1/2 animate-pulse rounded bg-slate-200" />
    </div>
  );
}
