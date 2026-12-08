"use client";

import { orgApi } from "@/lib/api";
import { payrollErrorText, type PayrollErrorLike } from "@/lib/payroll";
import {
  PRICE_BASE_CARDS, PRICE_BASE_EXAMPLE_LINE, PRICE_BASE_LABEL, PRICE_BASE_LOAD_FAILED, PRICE_BASE_OPTIONS_LEGEND, PRICE_BASE_ORDER, PRICE_BASE_WINDOW_TITLE,
  isPriceBaseChanged, previewLinesOf, priceBaseChangedState, priceBaseInfoOf, priceBaseWriteBody, type PriceBase,
} from "@/lib/payroll-price-base";
import { PayrollRuleSetting, type PayrollRuleDef } from "./payroll-rule-setting";

/** «От какой цены считаем зарплату» (ALGO-64, frames P1-P3): the second row of the same component; its window has the block «что изменится» of the server (a request of its own). */
const PRICE_BASE_RULE: PayrollRuleDef<PriceBase> = {
  testPrefix: "price-base",
  label: PRICE_BASE_LABEL,
  windowTitle: PRICE_BASE_WINDOW_TITLE,
  loadFailed: PRICE_BASE_LOAD_FAILED,
  legend: PRICE_BASE_OPTIONS_LEGEND,
  order: PRICE_BASE_ORDER,
  cards: PRICE_BASE_CARDS,
  intro: PRICE_BASE_EXAMPLE_LINE,
  load: async () => priceBaseInfoOf(await orgApi.getPayrollPriceBase()),
  write: async (value, seen) => priceBaseInfoOf(await orgApi.setPayrollPriceBase(priceBaseWriteBody(value, seen))),
  cancel: async (fromMonth) => priceBaseInfoOf(await orgApi.cancelPayrollPriceBasePending(fromMonth)),
  changed: (cause) => (isPriceBaseChanged(cause as PayrollErrorLike) ? { current: priceBaseChangedState(cause as { detail?: unknown }) } : null),
  errorText: (cause) => payrollErrorText(cause as PayrollErrorLike),
  preview: async (value, signal) => previewLinesOf(await orgApi.previewPayrollPriceBase(value, signal)),
};

export function PayrollPriceBaseSetting() {
  return <PayrollRuleSetting rule={PRICE_BASE_RULE} />;
}
