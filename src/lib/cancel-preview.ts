/**
 * «Урока не было»: what the cancellation does to money, from the dry run of the server (`POST …/attendance/reconcile/cancel?dry_run=true`, server 64a929b).
 * The words are the server's (`consequence`; `moneyEffects.payroll`: the sheets «было → станет»);
 * the vocabulary is §1 of the UX pack: «перерасчёт: долг уменьшится сразу».  Pure: no React.
 */
import { tidyMoneyText } from "./money-format";
import { effectLines, moneyEffectsOf, type EffectLine } from "./money-effects";

export interface CancelMoneyView {
  /** The sentence about the students: the sums with the money right, the server's own `consequence` without it; null when there is none. */
  students: string | null;
  /** The pay of the teachers (the owner's lines / the administrator's «изменится зарплата …»). */
  payroll: EffectLine[];
}

/** The sentence of the server about the students (`consequence` of the preview, `consequence` of `cancel-consequence`) as it is; null when it is absent or blank. */
export function consequenceTextOf(answer: unknown): string | null {
  const text = (answer as { consequence?: unknown } | null | undefined)?.consequence;
  return typeof text === "string" && text.trim() ? text.trim() : null;
}

export function cancelMoneyView(answer: unknown): CancelMoneyView {
  // DAYOFF-2А Р2-13: the sentence about the students is the server's own (`consequence`: «Ученикам зачтётся по 50 000 сум» / «…: всего S сум» / «Ученикам будет перерасчёт за этот урок»); the screen composes none
  const students: string | null = consequenceTextOf(answer);
  const payroll = effectLines(moneyEffectsOf(answer), { done: false }).filter((line) => line.key.startsWith("payroll"));
  return { students: students === null ? null : tidyMoneyText(students), payroll };
}
