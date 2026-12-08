"use client";

import { useId } from "react";
import { Radio } from "@/components/ui/radio";
import { BASIS_CARDS, BASIS_ORDER, sentenceCase, type PayBasis, type PayrollBasisOption } from "@/lib/payroll-basis";
import { orderedRuleOptions, type RuleCard, type RuleOption } from "@/lib/payroll-rule";

/** The options of the server in the order of the mock («за все проведённые» first); an option the server did not send is not drawn. */
export function orderedBasisOptions(options: ReadonlyArray<PayrollBasisOption>): PayrollBasisOption[] {
  return orderedRuleOptions(options, BASIS_ORDER);
}

/**
 * ALGO-64 (Э2): the cards of a choice of a rule of the centre - a radio, the name of the choice (the server's `words`), what it means and one example on the numbers of the mock.  The cards of a window are ONE height
 * (LESSONS 235): `grid auto-rows-fr` and a card `h-full` - the shorter card is as tall as the longer one at any width; every card carries `data-choice-card` for the measure of the test.  Used by the first step of the basis
 * (two columns), by the window of a change of the basis and by the window of the price base (one column).  `choice` null: none is chosen.  The name of a radio is the title of its card, the text and the example are
 * its description (not one long name); the group has its own short `legend` (not the title of the step or of the window: that is read once, by the heading).  `testPrefix` names the cards in the tests (`basis-card-held`).
 */
export function RuleChoiceCards<V extends string>({ options, order, cards, choice, onChoice, name, legend, columns = 2, disabled = false, testPrefix }: {
  options: ReadonlyArray<RuleOption<V>>;
  order: ReadonlyArray<V>;
  cards: Record<V, RuleCard>;
  choice: V | null;
  onChoice: (value: V) => void;
  name: string;
  legend: string;
  columns?: 1 | 2;
  disabled?: boolean;
  testPrefix: string;
}) {
  const base = useId();
  return (
    <fieldset className={`grid auto-rows-fr grid-cols-1 gap-3 ${columns === 2 ? "md:grid-cols-2" : ""}`} disabled={disabled}>
      <legend className="sr-only">{legend}</legend>
      {orderedRuleOptions(options, order).map((option) => {
        const card = cards[option.value];
        const selected = choice === option.value;
        return (
          <label
            key={option.value}
            data-testid={`${testPrefix}-card-${option.value}`}
            data-choice-card=""
            data-selected={selected ? "true" : "false"}
            className={`flex h-full cursor-pointer items-start gap-3 rounded-xl border p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500/40 ${selected ? "border-primary-400 bg-primary-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}
          >
            <Radio
              name={name} value={option.value} checked={selected} onChange={() => onChoice(option.value)} className="mt-0.5"
              aria-labelledby={`${base}-${option.value}-title`} aria-describedby={`${base}-${option.value}-text ${base}-${option.value}-example`}
            />
            <span className="min-w-0">
              <span id={`${base}-${option.value}-title`} className="block text-sm font-semibold text-slate-900">{option.title ?? sentenceCase(option.words)}</span>
              <span id={`${base}-${option.value}-text`} className="mt-1 block text-sm leading-5 text-slate-700">{option.text ?? card.text}</span>
              <span id={`${base}-${option.value}-example`} data-testid={`${testPrefix}-example-${option.value}`} className="mt-2 block text-xs tabular-nums text-slate-600">{option.example ?? card.example}</span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

/** The two cards of the basis of the pay (frames N1 and H2o). */
export function BasisChoiceCards({ options, choice, onChoice, name, legend, columns = 2, disabled = false }: {
  options: ReadonlyArray<PayrollBasisOption>;
  choice: PayBasis | null;
  onChoice: (value: PayBasis) => void;
  name: string;
  legend: string;
  columns?: 1 | 2;
  disabled?: boolean;
}) {
  return <RuleChoiceCards options={options} order={BASIS_ORDER} cards={BASIS_CARDS} choice={choice} onChoice={onChoice} name={name} legend={legend} columns={columns} disabled={disabled} testPrefix="basis" />;
}
