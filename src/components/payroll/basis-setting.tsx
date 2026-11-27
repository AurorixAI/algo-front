"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { orgApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ModalActions } from "@/components/ui/modal-actions";
import { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";
import { payrollErrorText, type PayrollErrorLike } from "@/lib/payroll";
import {
  BASIS_CANCEL_PENDING, BASIS_CHANGE_BUTTON, BASIS_KEEP_BUTTON, BASIS_LABEL, BASIS_LOAD_FAILED, BASIS_OPTIONS_LEGEND, BASIS_PICK_BUTTON, BASIS_PICK_OTHER, BASIS_STEP_WHY, BASIS_WINDOW_TITLE,
  basisChangedState, basisChangeButton, basisNowLine, isBasisChanged, seenOf, type PayBasis, type PayrollBasisInfo,
} from "@/lib/payroll-basis";
import { BasisChoiceCards } from "./basis-cards";

const labelClasses = "block text-sm font-semibold text-slate-700 mb-1.5";

/**
 * PAYROLL-MONTH B1, frames H2 / H2o «Настройки → Зарплата»: the row (`since_line`: «За все проведённые уроки · действует с самого начала»), the waiting change (`pending_line` and «Отменить» named by `cancel_label`),
 * «Изменить…» after them, the window of a change.  Every phrase is the server's; the window tells whether the choice acts at once or from the next month (`change_text`).  A write carries what this screen SAW
 * (`expected`); when the setting is not that any more (another tab, the first sheet saved, the change started) the server answers 409 `PAYROLL_BASIS_CHANGED` with the current state: the screen shows it and
 * the sentence of the server and the owner chooses again - the window never closes silently.  A waiting change is withdrawn by its own call (`DELETE .../pending?from=`), not by writing the value in force.
 * The divisor below it is another block and does not change.
 */
export function PayrollBasisSetting() {
  const [info, setInfo] = useState<PayrollBasisInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<PayBasis | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const sequence = useRef(0);
  const name = useId();

  const load = useCallback(() => {
    const mine = ++sequence.current;
    setFailed(false);
    orgApi.getPayrollBasis()
      .then((data) => { if (mine === sequence.current) setInfo(data); })
      .catch(() => { if (mine === sequence.current) setFailed(true); });
  }, []);
  useEffect(() => { load(); return () => { sequence.current += 1; }; }, [load, attempt]);

  if (failed) {
    return (
      <div role="alert" data-testid="basis-setting-error" className="flex flex-wrap items-center gap-3 rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm font-medium text-rose-700">
        {BASIS_LOAD_FAILED}
        <Button type="button" onClick={() => setAttempt((n) => n + 1)} variant="secondary" size="sm" className="border-danger-200 text-danger-700 hover:bg-danger-50">Повторить</Button>
      </div>
    );
  }
  if (info === null) return <div className="flex h-12 items-center"><Loader2 className="h-5 w-5 animate-spin text-primary-500" aria-label="Загрузка" /></div>;

  // what the window starts from: a waiting change is what the centre has chosen next, otherwise the value in force
  const target: PayBasis | null = info.pending?.basis ?? info.basis;
  const openWindow = () => { setChoice(target); setError(null); setRowError(null); setOpen(true); };
  const closeWindow = () => { if (!saving) setOpen(false); };
  const keeping = choice !== null && choice === info.basis;          // the value in force chosen again: with a waiting change that is its withdrawal, without one there is nothing to do
  const returning = keeping && info.pending !== null;
  const unchanged = choice === null || choice === target;

  /** 409 `PAYROLL_BASIS_CHANGED`: take the current state of the server in, say its sentence; returns whether it was that answer. */
  const refusedAsChanged = (cause: unknown, say: (text: string) => void): boolean => {
    if (!isBasisChanged(cause as PayrollErrorLike)) return false;
    const current = basisChangedState(cause as { detail?: unknown });
    if (current) setInfo(current);
    setChoice(null);
    say(payrollErrorText(cause as PayrollErrorLike));
    return true;
  };

  const submit = async () => {
    if (choice === null || unchanged || saving) return;
    setSaving(true);
    setError(null);
    try {
      setInfo(returning && info.pending ? await orgApi.cancelPayrollBasisPending(info.pending.from_month) : await orgApi.setPayrollBasis(choice, seenOf(info)));
      setRowError(null);
      setOpen(false);
    } catch (cause) {
      if (!refusedAsChanged(cause, setError)) setError(payrollErrorText(cause as PayrollErrorLike));
    } finally {
      setSaving(false);
    }
  };

  const cancelPending = async () => {
    if (!info.pending || saving) return;
    setSaving(true);
    setRowError(null);
    try {
      setInfo(await orgApi.cancelPayrollBasisPending(info.pending.from_month));
    } catch (cause) {
      if (!refusedAsChanged(cause, setRowError)) setRowError(payrollErrorText(cause as PayrollErrorLike));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="basis-setting" className="md:flex md:items-start md:justify-between md:gap-4">
      <div className="min-w-0">
        <p className={labelClasses}>{BASIS_LABEL}</p>
        <p data-testid="basis-row" className="text-sm text-slate-900">{info.since_line}</p>
        {info.pending && (
          <p data-testid="basis-pending" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
            <span className="min-w-0">{info.pending_line}</span>
            <Button type="button" variant="ghost" size="sm" className="max-sm:-ml-3" onClick={() => void cancelPending()} disabled={saving} aria-label={info.cancel_label ?? undefined} data-testid="basis-pending-cancel">{BASIS_CANCEL_PENDING}</Button>
          </p>
        )}
        {rowError && <p role="alert" data-testid="basis-row-error" className="mt-2 text-sm font-medium text-rose-700">{rowError}</p>}
      </div>
      <Button type="button" variant="secondary" size="md" className="mt-3 md:mt-0 md:shrink-0" onClick={openWindow} data-testid="basis-change">{info.chosen ? BASIS_CHANGE_BUTTON : BASIS_PICK_BUTTON}</Button>

      <Modal
        open={open}
        title={BASIS_WINDOW_TITLE}
        description={basisNowLine(info.words)}
        onClose={closeWindow}
        busy={saving}
        size="md"
        footerClassName={MODAL_ACTIONS_FOOTER_CLASS}
        footer={(
          <ModalActions
            primary={returning ? BASIS_KEEP_BUTTON : basisChangeButton(info)}
            onPrimary={() => void submit()}
            disabled={unchanged}
            why={unchanged ? (choice === null ? BASIS_STEP_WHY : BASIS_PICK_OTHER) : null}
            busy={saving}
            onCancel={closeWindow}
            testId="basis-window-submit"
          />
        )}
      >
        <div className="space-y-3">
          <BasisChoiceCards options={info.options} choice={choice} onChoice={(value) => { setChoice(value); setError(null); }} name={name} legend={BASIS_OPTIONS_LEGEND} columns={1} disabled={saving} />
          {!returning && <p data-testid="basis-change-text" className="text-sm text-slate-700">{info.change_text}</p>}
          {error && <p role="alert" data-testid="basis-window-error" className="text-sm font-medium text-rose-700">{error}</p>}
        </div>
      </Modal>
    </div>
  );
}
