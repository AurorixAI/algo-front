"use client";

import { useId } from "react";
import { Radio } from "@/components/ui/radio";
import { BASIS_CARDS, BASIS_ORDER, sentenceCase, type PayBasis, type PayrollBasisOption } from "@/lib/payroll-basis";

/** The options of the server in the order of the mock («за все проведённые» first); an option the server did not send is not drawn. */
export function orderedBasisOptions(options: ReadonlyArray<PayrollBasisOption>): PayrollBasisOption[] {
  return BASIS_ORDER.flatMap((value) => options.filter((option) => option.value === value));
}

/**
 * The two cards of a choice of the basis (frames N1 and H2o): a radio, the name of the choice (the server's `words`), what it means and one example on the numbers of the mock.  Used by the first step
 * (two columns) and by the window of a change (one column).  `choice` null: none is chosen.  The name of a radio is the title of its card, the text and the example are its description (not one long
 * name); the group has its own short `legend` (not the title of the step or of the window: that is read once, by the heading).
 */
export function BasisChoiceCards({ options, choice, onChoice, name, legend, columns = 2, disabled = false }: {
  options: ReadonlyArray<PayrollBasisOption>;
  choice: PayBasis | null;
  onChoice: (value: PayBasis) => void;
  name: string;
  legend: string;
  columns?: 1 | 2;
  disabled?: boolean;
}) {
  const base = useId();
  return (
    <fieldset className={`grid grid-cols-1 gap-3 ${columns === 2 ? "md:grid-cols-2" : ""}`} disabled={disabled}>
      <legend className="sr-only">{legend}</legend>
      {orderedBasisOptions(options).map((option) => {
        const card = BASIS_CARDS[option.value];
        const selected = choice === option.value;
        return (
          <label
            key={option.value}
            data-testid={`basis-card-${option.value}`}
            data-selected={selected ? "true" : "false"}
            className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500/40 ${selected ? "border-primary-400 bg-primary-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}
          >
            <Radio
              name={name} value={option.value} checked={selected} onChange={() => onChoice(option.value)} className="mt-0.5"
              aria-labelledby={`${base}-${option.value}-title`} aria-describedby={`${base}-${option.value}-text ${base}-${option.value}-example`}
            />
            <span className="min-w-0">
              <span id={`${base}-${option.value}-title`} className="block text-sm font-semibold text-slate-900">{sentenceCase(option.words)}</span>
              <span id={`${base}-${option.value}-text`} className="mt-1 block text-sm leading-5 text-slate-700">{card.text}</span>
              <span id={`${base}-${option.value}-example`} data-testid={`basis-example-${option.value}`} className="mt-2 block text-xs tabular-nums text-slate-600">{card.example}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
