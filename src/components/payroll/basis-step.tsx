"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { orgApi } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { DataLoadError } from "@/components/ui/data-load-error";
import { Radio } from "@/components/ui/radio";
import { SkeletonRows } from "@/components/ui/skeleton";
import { payrollErrorText, type PayrollErrorLike } from "@/lib/payroll";
import {
  BASIS_CARDS, BASIS_ORDER, BASIS_STEP_BUTTON, BASIS_STEP_FAILED, BASIS_STEP_LATER, BASIS_STEP_LEDE, BASIS_STEP_TITLE, BASIS_STEP_WHY, sentenceCase,
  type PayBasis, type PayrollBasisInfo,
} from "@/lib/payroll-basis";

/**
 * PAYROLL-MONTH B1, frames N1 / N1m: «Как вы платите преподавателям?» - the one step the owner makes while the centre has no basis (every payroll route answers 409 `PAYROLL_BASIS_REQUIRED`):
 * two cards, NONE chosen beforehand, «Продолжить» is off until one is.  The names of the choices are the server's (`options[].words`); the explanations and the example are the words of the mock.
 * The choice acts for all the months (the first one); the screen then reads its own data again (`onChosen`).
 */
export function PayrollBasisStep({ onChosen }: { onChosen: (info: PayrollBasisInfo) => void }) {
  const [info, setInfo] = useState<PayrollBasisInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<PayBasis | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
    if (!choice || saving) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await orgApi.setPayrollBasis(choice);
      onChosen(saved);
    } catch (cause) {
      setError(payrollErrorText(cause as PayrollErrorLike));
      setSaving(false);
    }
  };

  const options = info ? BASIS_ORDER.map((value) => info.options.find((option) => option.value === value)).filter((option) => option !== undefined) : [];
  const whyId = `${name}-why`;

  return (
    <section aria-label={BASIS_STEP_TITLE} data-testid="basis-step" className="rounded-card border border-slate-200 bg-white p-4 md:p-6">
      <h2 className="text-lg font-bold text-slate-900">{BASIS_STEP_TITLE}</h2>
      <p className="mt-1 text-sm text-slate-600">{BASIS_STEP_LEDE}</p>

      {failed ? (
        <DataLoadError compact className="mt-4" title={BASIS_STEP_FAILED} message={null} onRetry={() => setAttempt((n) => n + 1)} />
      ) : info === null ? (
        <div className="mt-4"><SkeletonRows count={2} label="Загружаем варианты…" testId="basis-step-loading" /></div>
      ) : (
        <>
          <fieldset className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2" disabled={saving}>
            <legend className="sr-only">{BASIS_STEP_TITLE}</legend>
            {options.map((option) => {
              const card = BASIS_CARDS[option.value];
              const selected = choice === option.value;
              return (
                <label
                  key={option.value}
                  data-testid={`basis-card-${option.value}`}
                  data-selected={selected ? "true" : "false"}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500/40 ${selected ? "border-primary-400 bg-primary-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}
                >
                  <Radio name={name} value={option.value} checked={selected} onChange={() => { setChoice(option.value); setError(null); }} className="mt-0.5" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-slate-900">{sentenceCase(option.words)}</span>
                    <span className="mt-1 block text-sm leading-5 text-slate-700">{card.text}</span>
                    <span data-testid={`basis-example-${option.value}`} className="mt-2 block text-xs tabular-nums text-slate-600">{card.example}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>

          <div className="mt-5 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
            <p data-testid="basis-step-later" className="min-w-0 text-sm text-slate-600 md:max-w-xl">{BASIS_STEP_LATER}</p>
            <div className="flex flex-col items-stretch gap-1.5 md:items-end">
              <Button type="button" variant="primary" size="md" onClick={() => void submit()} disabled={!choice} loading={saving} aria-describedby={choice ? undefined : whyId} data-testid="basis-step-continue">
                {BASIS_STEP_BUTTON}
              </Button>
              {!choice && <p id={whyId} data-testid="basis-step-why" className="text-xs text-slate-600 md:text-right">{BASIS_STEP_WHY}</p>}
            </div>
          </div>
          {error && <p role="alert" data-testid="basis-step-error" className="mt-3 text-sm font-medium text-rose-700">{error}</p>}
        </>
      )}
    </section>
  );
}
