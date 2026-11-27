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
  BASIS_STEP_WHY, BASIS_CANCEL_PENDING, BASIS_CHANGE_BUTTON, BASIS_LABEL, BASIS_LOAD_FAILED, BASIS_WINDOW_TITLE, basisChangeButton, basisNowLine, basisRowText,
  type PayBasis, type PayrollBasisInfo,
} from "@/lib/payroll-basis";
import { BasisChoiceCards } from "./basis-cards";

const labelClasses = "block text-sm font-semibold text-slate-700 mb-1.5";

/**
 * PAYROLL-MONTH B1, frames H2 / H2o «Настройки → Зарплата»: the row «За что платим преподавателю: … · действует с …» with «Изменить…», the window of a change and - when a change is waiting - its
 * line with «Отменить».  Everything said comes from the server (`text` parts, `change_text`, `pending.text`): the window tells whether the choice acts at once (nothing is written for the payroll yet) or
 * from the next month.  Setting the value in force again withdraws a waiting change (that is what «Отменить» sends).  The divisor below it is another block and does not change.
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
  const openWindow = () => { setChoice(target); setError(null); setOpen(true); };
  const closeWindow = () => { if (!saving) setOpen(false); };
  const unchanged = choice === null || choice === target;
  const returning = info.pending !== null && choice === info.basis;

  const submit = async () => {
    if (choice === null || unchanged || saving) return;
    setSaving(true);
    setError(null);
    try {
      setInfo(await orgApi.setPayrollBasis(choice));
      setOpen(false);
    } catch (cause) {
      setError(payrollErrorText(cause as PayrollErrorLike));
    } finally {
      setSaving(false);
    }
  };

  const cancelPending = async () => {
    if (!info.basis || saving) return;
    setSaving(true);
    setRowError(null);
    try {
      setInfo(await orgApi.setPayrollBasis(info.basis));
    } catch (cause) {
      setRowError(payrollErrorText(cause as PayrollErrorLike));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div data-testid="basis-setting">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className={labelClasses}>{BASIS_LABEL}</p>
          <p data-testid="basis-row" className="text-sm text-slate-900">{basisRowText(info)}</p>
        </div>
        <Button type="button" variant="secondary" size="md" onClick={openWindow} data-testid="basis-change">{info.chosen ? BASIS_CHANGE_BUTTON : "Выбрать…"}</Button>
      </div>
      {info.pending && (
        <p data-testid="basis-pending" className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-700">
          <span className="min-w-0">{info.pending.text}</span>
          <Button type="button" variant="ghost" size="sm" className="max-sm:-ml-3" onClick={() => void cancelPending()} disabled={saving} data-testid="basis-pending-cancel">{BASIS_CANCEL_PENDING}</Button>
        </p>
      )}
      {rowError && <p role="alert" data-testid="basis-row-error" className="mt-2 text-sm font-medium text-rose-700">{rowError}</p>}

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
            primary={returning ? "Оставить как сейчас" : basisChangeButton(info)}
            onPrimary={() => void submit()}
            disabled={unchanged}
            why={unchanged ? (choice === null ? BASIS_STEP_WHY : "Выберите другой вариант") : null}
            busy={saving}
            onCancel={closeWindow}
            testId="basis-window-submit"
          />
        )}
      >
        <div className="space-y-3">
          <BasisChoiceCards options={info.options} choice={choice} onChoice={(value) => { setChoice(value); setError(null); }} name={name} legend={BASIS_WINDOW_TITLE} columns={1} disabled={saving} />
          <p data-testid="basis-change-text" className="text-sm text-slate-700">{info.change_text}</p>
          {error && <p role="alert" data-testid="basis-window-error" className="text-sm font-medium text-rose-700">{error}</p>}
        </div>
      </Modal>
    </div>
  );
}
