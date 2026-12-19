"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { isTransientApiError, orgApi } from "@/lib/api";
import { formatBusinessDate } from "@/lib/business-time";
import { REASON_MAX, type MembershipPaymentRow, type OpeningBrief } from "@/lib/payments";
import {
  buildOpeningPut,
  emptyOpeningValues,
  logicaError,
  OPENING_TITLE,
  openingImpactLines,
  openingIsEmpty,
  openingValuesFrom,
  validateOpening,
  type ImpactMoney,
  type OpeningFormValues,
} from "@/lib/payments-logica";
import { createRequestSequence } from "@/lib/request-sequence";
import { DRY_RUN_REASON } from "@/lib/dry-run";
import { probeFailureOf, type ProbeFailure } from "@/lib/probe-failure";
import { EFFECTS_LOADING_TEXT, EFFECTS_RETRY_LABEL } from "@/lib/money-effects";
import { CONFIRM_FOOTER_CLASS, ConfirmFooter } from "@/components/money/dialog-footer";
import { IssuedDebtSection, IssuedRefusal } from "@/components/money/issued-debt-block";
import { useIssuedGate } from "@/lib/use-issued-gate";
import { isIssuedNeedsRight, refusalWords } from "@/lib/issued-debt";
import { Modal } from "@/components/ui/modal";
import { Notice } from "@/components/ui/notice";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { tidyMoneyText } from "@/lib/money-format";
import { PRICE_FIELD, PRICE_LABEL } from "@/components/payments/price-fields";
import { OpeningBalanceFields } from "./opening-balance-fields";

const IMPACT_DEBOUNCE_MS = 350;

/** The money part of the form: the server writes nothing when the sum and the dates are the same, so a note alone is not a change. */
const moneyKeyOf = (values: OpeningFormValues): string => JSON.stringify([values.paidUntil, values.debt.replace(/\D/g, ""), values.debtOn]);

/**
 * The answer with the live record comes after the person may have begun to type.  Field by field: a field still equal to what the window opened with takes the answer,
 * a field the person changed keeps what he put in.  The reason is the person's alone and the answer never touches it.
 */
export function mergeLiveOpening(current: OpeningFormValues, opened: OpeningFormValues, live: OpeningFormValues): OpeningFormValues {
  const take = <K extends "paidUntil" | "debt" | "debtOn" | "note">(field: K): string => (current[field] === opened[field] ? live[field] : current[field]);
  return { paidUntil: take("paidUntil"), debt: take("debt"), debtOn: take("debtOn"), note: take("note"), reason: current.reason };
}

/**
 * «Остаток на начало учёта» in the card of the student (Оплаты → группа → ⋯): record, change or remove what the student had before
 * ALGO.  Under the fields the server's calculation of the change (balance and «оплачено до» before → after); a replacement over money
 * that is already taken needs a reason (the server says so with `REASON_REQUIRED`, the field is there from the start).
 */
export function OpeningBalanceDialog({
  open, membershipId, studentName, groupName, opening, hasPayments = false, enrolDate, accountingStart, floor, onClose, onSaved,
}: {
  open: boolean;
  membershipId: string;
  studentName: string;
  groupName: string;
  /** The live one, if any (from the row of the list). */
  opening: OpeningBrief | null;
  /** The row shows that the student has money records (a payment): the reason is asked from the start, not after the server's refusal. */
  hasPayments?: boolean;
  /** The day the membership started, when the card knows it. */
  enrolDate?: string | null;
  accountingStart?: string | null;
  /** `L` from the server, when the caller has it. */
  floor?: string | null;
  onClose: () => void;
  /** The server accepted it: the row it sends back replaces the one the card holds. */
  onSaved: (row: MembershipPaymentRow | null, removed: boolean) => void;
}) {
  const today = useMemo(() => formatBusinessDate(), [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const [values, setValues] = useState<OpeningFormValues>(emptyOpeningValues);
  /** The form as it was read: «Сохранить» is on only when something differs. */
  const [baseline, setBaseline] = useState<OpeningFormValues>(emptyOpeningValues);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [impact, setImpact] = useState<ImpactMoney | null>(null);
  /** Money-1 V4: the dry run's `OPENING_OVER_PAYMENTS` (the server's sentence) and the tick «Понятно, покрытие изменится» (for this form only). */
  const [overPayments, setOverPayments] = useState<string | null>(null);
  const [understoodKey, setUnderstoodKey] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  /** LEDGER-FREEZE Б1: the answer of the dry run (its `issued` is the debt to confirm) and the refusal of a role without the money right (amber, the save stays off). */
  const [dryAnswer, setDryAnswer] = useState<unknown>(null);
  const [noRight, setNoRight] = useState<string | null>(null);
  /** Spec 85: the dry run FAILED (a cut line, a 503, a refusal for a reason): the button is shut and the words stand until the money part of the form (the sum, the dates) changes - a note or a reason does not wipe them. */
  const [calcFailure, setCalcFailure] = useState<ProbeFailure | null>(null);
  const [calcNonce, setCalcNonce] = useState(0);
  const sequence = useRef(createRequestSequence());
  const valuesRef = useRef(values);
  valuesRef.current = values;
  /** The live record: «Сохранить» waits for it (the PUT replaces the record whole, a note or a date the person has not seen would be written over).  `retry`: a transient failure (`isTransientApiError`) - «Повторить» can change it. */
  const [live, setLive] = useState<{ status: "loading" | "ready" | "failed"; message?: string; retry?: boolean }>({ status: "ready" });
  const [liveNonce, setLiveNonce] = useState(0);
  /** The answer was `null`: somebody removed the record meanwhile - the form goes on as a first record (the fields the person did not touch are empty). */
  const [gone, setGone] = useState(false);
  /** The server asked for the reason (`REASON_REQUIRED`): the field is shown and takes the focus. */
  const [needsReason, setNeedsReason] = useState(false);
  const [focusReason, setFocusReason] = useState(0);
  const openedRef = useRef<OpeningFormValues>(emptyOpeningValues());
  const reasonRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const calcFailureRef = useRef<HTMLParagraphElement>(null);

  // The note of the live record is not in the row: read it when the dialog opens.
  useEffect(() => {
    if (!open) return;
    const opened = openingValuesFrom(opening);
    openedRef.current = opened;
    setValues(opened);
    setBaseline(opened);
    setBusy(false);
    setError(null);
    setImpact(null);
    setOverPayments(null);
    setUnderstoodKey(null);
    setGone(false);
    setNeedsReason(false);
    // restarts when opened for another membership, not when the row refreshes behind it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, membershipId]);

  useEffect(() => {
    if (!open) return undefined;
    if (!opening) { setLive({ status: "ready" }); return undefined; }
    let cancelled = false;
    setLive({ status: "loading" });
    orgApi.getOpeningBalance(membershipId)
      .then((record) => {
        if (cancelled) return;
        const answer = openingValuesFrom(record);      // `null` (removed by somebody else) is an empty record: no words are made up for it
        setGone(record === null);
        setValues((prev) => mergeLiveOpening(prev, openedRef.current, answer));
        setBaseline(answer);                           // the point of comparison is the answer: what the person changed meanwhile is a change
        setLive({ status: "ready" });
      })
      .catch((cause) => {
        if (cancelled) return;
        // spec 86 п.3: a failure a repeat can cure says OUR words, the server's words are for a refusal for a reason (4xx)
        const failure = probeFailureOf(cause, "Не удалось загрузить остаток");
        setLive({ status: "failed", message: failure.message, retry: failure.retry });
      });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, membershipId, liveNonce]);

  // the refusal stands under the form: the focus goes to the field of the reason and the page is scrolled so that the refusal is seen with it (a phone shows a part of the window)
  useEffect(() => {
    if (focusReason === 0) return;
    reasonRef.current?.focus({ preventScroll: true });
    errorRef.current?.scrollIntoView({ block: "nearest" });
  }, [focusReason]);

  // the words of a failed calculation come where the person looks (a phone shows a part of the window): they are scrolled into view as the refusal of a write is
  useEffect(() => {
    if (calcFailure) calcFailureRef.current?.scrollIntoView({ block: "nearest" });
  }, [calcFailure]);

  const hasLive = opening !== null && !gone;
  const empty = openingIsEmpty(values);
  const problem = validateOpening(values, { enrolDate: enrolDate ?? null, accountingStart, floor, today });
  const moneyKey = moneyKeyOf(values);
  const unchanged = moneyKey === moneyKeyOf(baseline);
  const removing = empty && hasLive;

  // The server's calculation of exactly this form (dry run).
  useEffect(() => {
    if (!open) return undefined;
    const token = sequence.current.next();
    if (problem || (empty && !hasLive) || unchanged || live.status !== "ready") {
      setImpact(null);
      setOverPayments(null);
      setDryAnswer(null);
      setNoRight(null);
      setCalcFailure(null);
      setChecking(false);
      return () => { sequence.current.next(); };
    }
    setCalcFailure(null);
    setChecking(true);
    const timer = setTimeout(() => {
      orgApi.putOpeningBalance(membershipId, buildOpeningPut({ ...valuesRef.current, reason: DRY_RUN_REASON }), { dryRun: true })
        .then((result) => { if (sequence.current.isCurrent(token)) { setDryAnswer(result); setNoRight(null); setImpact(result.impact); setOverPayments((result.warnings ?? []).find((warning) => warning.code === "OPENING_OVER_PAYMENTS")?.message ?? null); setChecking(false); } })
        .catch((cause) => {
          if (!sequence.current.isCurrent(token)) return;
          setImpact(null);
          setOverPayments(null);
          setDryAnswer(null);
          setChecking(false);
          if (isIssuedNeedsRight(cause)) { setNoRight(refusalWords(cause)); return; }
          // A failed run (spec 85): the words (the server's, or ours), the button shut; «Повторить» only for a transient failure.  The dry run always carries the service reason, so no `REASON_REQUIRED` comes from it.
          setCalcFailure(probeFailureOf(cause));
        });
    }, IMPACT_DEBOUNCE_MS);
    return () => { clearTimeout(timer); sequence.current.next(); };
    // `values` is a new object on every render; `moneyKey` stands for what the run depends on (the note and the reason do not change the calculation).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, membershipId, moneyKey, problem, empty, unchanged, hasLive, live.status, calcNonce]);

  const submit = async () => {
    if (busy || checking || calcFailure !== null || live.status !== "ready" || gate.unreadable) return;
    if (problem) { setError(problem); return; }
    if (empty && !hasLive) return;
    setBusy(true);
    setError(null);
    try {
      const result = await orgApi.putOpeningBalance(membershipId, { ...buildOpeningPut(values), ...gate.body });
      onSaved(result.row, result.opening === null);
      onClose();
    } catch (cause) {
      if (gate.take(cause)) return;          // 409 «список долгов изменился»: the fresh block, the window stays open
      const failure = logicaError(cause, "Не удалось сохранить остаток");
      if (failure.code === "REASON_REQUIRED") { setNeedsReason(true); setFocusReason((count) => count + 1); }
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  };

  const gate = useIssuedGate(moneyKey, dryAnswer);
  const lines = openingImpactLines(impact);
  const needsTick = overPayments !== null && !checking && !problem;
  const understood = understoodKey === moneyKey;

  return (
    <Modal
      open={open}
      title={OPENING_TITLE}
      description={`${studentName} · ${groupName}`}
      onClose={onClose}
      busy={busy}
      footerClassName={CONFIRM_FOOTER_CLASS}
      footer={<ConfirmFooter primary={gate.label(removing ? "Убрать остаток" : "Сохранить")} tone={removing ? "danger" : "primary"} submitFor="opening-form" busy={busy} disabled={live.status !== "ready" || checking || calcFailure !== null || noRight !== null || gate.unreadable || Boolean(problem) || unchanged || (empty && !hasLive) || (needsTick && !understood)} why={problem ? String(problem) : live.status === "loading" ? "Загружаем остаток…" : live.status === "failed" || calcFailure || noRight !== null ? null : checking ? EFFECTS_LOADING_TEXT : unchanged ? "Измените остаток, чтобы сохранить" : needsTick && !understood ? "Отметьте, что покрытие изменится" : "Заполните остаток"} whyId="opening-why" onCancel={onClose} testId="opening-save" />}
    >
      <form id="opening-form" onSubmit={(event) => { event.preventDefault(); void submit(); }} className="space-y-4 pb-2" noValidate>
        {live.status === "failed" && (
          <p role="alert" data-testid="opening-live-failed" className="rounded-xl bg-rose-50 px-3.5 py-3 text-sm font-medium text-rose-800">
            {live.message}{live.retry && <> <Button type="button" variant="ghost" size="sm" onClick={() => setLiveNonce((value) => value + 1)} data-testid="opening-live-retry" className="!min-h-0 !px-1 !py-0 align-baseline font-semibold text-rose-800 underline hover:bg-transparent hover:text-rose-900">Повторить</Button></>}
          </p>
        )}

        <OpeningBalanceFields
          idPrefix="opening"
          values={values}
          onChange={(patch) => { setError(null); setValues((prev) => ({ ...prev, ...patch })); }}
          enrolDate={enrolDate ?? null}
          today={today}
          accountingStart={accountingStart}
          floor={floor}
          line={!hasLive || !empty}
        />

        <div>
          <label htmlFor="opening-note" className={PRICE_LABEL}>Примечание <span className="font-normal text-slate-500">(необязательно)</span></label>
          <input id="opening-note" value={values.note} onChange={(event) => { setError(null); const note = event.target.value; setValues((prev) => ({ ...prev, note })); }} maxLength={300} autoComplete="off" placeholder="Например: из таблицы Excel" className={PRICE_FIELD} />
        </div>

        {(hasLive || hasPayments || needsReason) && (
          <div>
            <label htmlFor="opening-reason" className={PRICE_LABEL}>Причина <span className="font-normal text-slate-500">(нужна, если у ученика уже есть оплаты)</span></label>
            <input id="opening-reason" ref={reasonRef} value={values.reason} onChange={(event) => { setError(null); const reason = event.target.value; setValues((prev) => ({ ...prev, reason })); }} maxLength={REASON_MAX} autoComplete="off" className={PRICE_FIELD} />
          </div>
        )}

        {(checking || lines.length > 0) && !problem && (
          <div aria-live="polite" className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-3 text-xs text-slate-700" data-testid="opening-impact">
            <p className="font-semibold text-slate-800">Что изменится</p>
            {checking ? <p className="inline-flex items-center gap-1.5 text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" />Считаем…</p> : lines.map((line) => <p key={line}>{line}</p>)}
          </div>
        )}

        {calcFailure && !problem && (
          <p ref={calcFailureRef} role="alert" data-testid="opening-calc-failed" className="rounded-xl bg-rose-50 px-3.5 py-3 text-sm font-medium text-rose-800">
            {calcFailure.message}{calcFailure.retry && <> <Button type="button" variant="ghost" size="sm" onClick={() => setCalcNonce((value) => value + 1)} data-testid="opening-calc-retry" className="!min-h-0 !px-1 !py-0 align-baseline font-semibold text-rose-800 underline hover:bg-transparent hover:text-rose-900">{EFFECTS_RETRY_LABEL}</Button></>}
          </p>
        )}

        {noRight !== null && <IssuedRefusal message={noRight} />}
        {!checking && !problem && <IssuedDebtSection block={gate.issued} changedMessage={gate.changedMessage} unreadable={gate.unreadable} studentKnown />}

        {needsTick && (
          <div className="space-y-2" data-testid="opening-over-payments">
            <Notice variant="warning" compact>{tidyMoneyText(overPayments)}</Notice>
            <label className="flex min-h-10 items-center gap-2 text-sm text-slate-800">
              <Checkbox checked={understood} onChange={(event) => setUnderstoodKey(event.target.checked ? moneyKey : null)} data-testid="opening-over-payments-ok" />
              Понятно, покрытие изменится
            </label>
          </div>
        )}

        {problem && !empty && <p role="alert" className="text-xs font-medium text-rose-700">{problem}</p>}
        {error && <p ref={errorRef} role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
      </form>
    </Modal>
  );
}
