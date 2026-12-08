"use client";

import { orgApi } from "@/lib/api";
import { payrollErrorText, type PayrollErrorLike } from "@/lib/payroll";
import {
  BASIS_CARDS, BASIS_LABEL, BASIS_LOAD_FAILED, BASIS_OPTIONS_LEGEND, BASIS_ORDER, BASIS_WINDOW_TITLE, basisChangedState, basisChangeButton, isBasisChanged, seenOf,
  type PayBasis, type PayrollBasisInfo,
} from "@/lib/payroll-basis";
import type { RuleInfo } from "@/lib/payroll-rule";
import { PayrollRuleSetting, type PayrollRuleDef } from "./payroll-rule-setting";

/** The reading of the basis as the shared reading of a rule (the words are the server's; the main button of the window is made from `change_immediate` and the month, as before). */
function basisRuleInfo(info: PayrollBasisInfo): RuleInfo<PayBasis> {
  return {
    chosen: info.chosen, value: info.basis, words: info.words,
    pending: info.pending ? { value: info.pending.basis, words: info.pending.words, from_month: info.pending.from_month } : null,
    since_line: info.since_line, pending_line: info.pending_line, cancel_label: info.cancel_label,
    options: info.options, change_text: info.change_text, change_button: basisChangeButton(info), immediate: info.change_immediate,
  };
}

/** «За что платим преподавателю»: the setting of the basis of the pay (PAYROLL-MONTH B1, frames H2 / H2o) as a definition of the common row of a rule. */
const BASIS_RULE: PayrollRuleDef<PayBasis> = {
  testPrefix: "basis",
  label: BASIS_LABEL,
  windowTitle: BASIS_WINDOW_TITLE,
  loadFailed: BASIS_LOAD_FAILED,
  legend: BASIS_OPTIONS_LEGEND,
  order: BASIS_ORDER,
  cards: BASIS_CARDS,
  load: async () => basisRuleInfo(await orgApi.getPayrollBasis()),
  write: async (value, seen) => basisRuleInfo(await orgApi.setPayrollBasis(value, seenOf({ basis: seen.value, pending: seen.pending ? { basis: seen.pending.value, words: seen.pending.words, from_month: seen.pending.from_month, from_text: "" } : null, change_immediate: seen.immediate }))),
  cancel: async (fromMonth) => basisRuleInfo(await orgApi.cancelPayrollBasisPending(fromMonth)),
  changed: (cause) => {
    if (!isBasisChanged(cause as PayrollErrorLike)) return null;
    const current = basisChangedState(cause as { detail?: unknown });
    return { current: current ? basisRuleInfo(current) : null };
  },
  errorText: (cause) => payrollErrorText(cause as PayrollErrorLike),
};

/** PAYROLL-MONTH B1, frames H2 / H2o «Настройки → Зарплата»: the row of the basis of the pay and the window of its change (see `PayrollRuleSetting`).  The divisor below it is another block and does not change. */
export function PayrollBasisSetting() {
  return <PayrollRuleSetting rule={BASIS_RULE} />;
}
