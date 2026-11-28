"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { orgApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { DataLoadError } from "@/components/ui/data-load-error";
import { SkeletonRows } from "@/components/ui/skeleton";
import { BasisChoiceCards } from "./basis-cards";
import { payrollErrorText, type PayrollErrorLike } from "@/lib/payroll";
import {
  BASIS_OPTIONS_LEGEND, BASIS_STEP_BUTTON, BASIS_STEP_FAILED, BASIS_STEP_LEDE, BASIS_STEP_TITLE, BASIS_STEP_WHY, basisChangedState, basisChosenNowLine, isBasisChanged, seenOf, type PayBasis, type PayrollBasisInfo,
} from "@/lib/payroll-basis";

/**
 * PAYROLL-MONTH B1, frames N1 / N1m: «Как вы платите преподавателям?» - the one step the owner makes while the centre has no basis (every payroll route answers 409 `PAYROLL_BASIS_REQUIRED`):
 * two cards, NONE chosen beforehand, «Продолжить» is off until one is.  The names of the choices are the server's (`options[].words`); the explanations and the example are the words of the mock.
 * The choice acts for all the months (the first one); the screen then reads its own data again (`onChosen`).  The write carries what this screen SAW (`expected`): when another owner or tab has chosen in the
 * meantime the server answers 409 `PAYROLL_BASIS_CHANGED` - the step shows the server's sentence and what is chosen now (`since_line`) and «Продолжить» opens the list: the basis is changed in the settings only, the step offers no second choice.
 */
export function PayrollBasisStep({ onChosen }: { onChosen: (info: PayrollBasisInfo) => void }) {
  const [info, setInfo] = useState<PayrollBasisInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<PayBasis | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [taken, setTaken] = useState<PayrollBasisInfo | null>(null);   // another owner has chosen meanwhile: what the server has now (no second choice here)
  const name = useId();
  const sequence = useRef(0);

  const load = useCallback(() => {
    const mine = ++sequence.current;
    setFailed(false);
    orgApi.getPayrollBasis()
      .then((data) => { if (mine === sequence.current) setInfo(data); })
      .catch(() => { if (mine === sequence.current) setFailed(true); });
  }, []);
  useEffect(() => { load(); return () => { sequence.current += 1; }; }, [load, attempt]);

  const submit = async () => {
    if (!choice || saving || info === null) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await orgApi.setPayrollBasis(choice, seenOf(info));
      onChosen(saved);
    } catch (cause) {
      const current = isBasisChanged(cause as PayrollErrorLike) ? basisChangedState(cause as { detail?: unknown }) : null;
      if (current?.chosen) setTaken(current);
      else if (current) { setInfo(current); setChoice(null); }
      setError(payrollErrorText(cause as PayrollErrorLike));
      setSaving(false);
    }
  };

  const whyId = `${name}-why`;

  return (
    <section data-testid="basis-step" className="rounded-card border border-slate-200 bg-white p-4 md:p-6">
      <h2 className="text-lg font-bold text-slate-900">{BASIS_STEP_TITLE}</h2>
      {!taken && <p data-testid="basis-step-lede" className="mt-1 text-sm text-slate-600">{BASIS_STEP_LEDE}</p>}

      {failed ? (
        <DataLoadError compact className="mt-4" title={BASIS_STEP_FAILED} message={null} onRetry={() => setAttempt((n) => n + 1)} />
      ) : taken ? (
        <>
          {error && <p role="alert" data-testid="basis-step-error" className="mt-4 text-sm font-medium text-rose-700">{error}</p>}
          <p data-testid="basis-step-current" className="mt-3 text-sm font-medium text-slate-800">{basisChosenNowLine(taken.since_line)}</p>
          <div className="mt-5 flex md:justify-end">
            <Button type="button" variant="primary" size="md" className="max-md:w-full" onClick={() => onChosen(taken)} data-testid="basis-step-continue">{BASIS_STEP_BUTTON}</Button>
          </div>
        </>
      ) : info === null ? (
        <div className="mt-4"><SkeletonRows count={2} label="Загружаем варианты…" testId="basis-step-loading" /></div>
      ) : (
        <>
          <div className="mt-4">
            <BasisChoiceCards options={info.options} choice={choice} onChoice={(value) => { setChoice(value); setError(null); }} name={name} legend={BASIS_OPTIONS_LEGEND} disabled={saving} />
          </div>

          {info.chosen && <p data-testid="basis-step-current" className="mt-3 text-sm font-medium text-slate-800">{basisChosenNowLine(info.since_line)}</p>}
          <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <p data-testid="basis-step-later" className="min-w-0 text-sm text-slate-600 md:max-w-xl">{info.step_hint}</p>
            <div className="flex flex-col items-stretch gap-1.5 md:shrink-0 md:items-end">
              <Button type="button" variant="primary" size="md" onClick={() => void submit()} disabled={!choice} loading={saving} aria-describedby={choice ? undefined : whyId} data-testid="basis-step-continue">
                {BASIS_STEP_BUTTON}
              </Button>
              {!choice && <p id={whyId} data-testid="basis-step-why" className="text-xs text-slate-600 md:whitespace-nowrap md:text-right">{BASIS_STEP_WHY}</p>}
            </div>
          </div>
          {error && <p role="alert" data-testid="basis-step-error" className="mt-3 text-sm font-medium text-rose-700">{error}</p>}
        </>
      )}
    </section>
  );
}
