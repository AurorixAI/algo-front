/**
 * ALGO-64 (Э1): ONE row of a rule of the centre in «Настройки → Зарплата» - a label, the value in force with its words, the change that waits, the window with the cards of the choice.  The basis of the pay («За что платим
 * преподавателю») and the price the percent is taken from («От какой цены считаем зарплату») are two instances of the same component (`PayrollRuleSetting`); this module names what the component needs from a rule.  The words
 * (`since_line`, `pending_line`, `cancel_label`, `change_text`, the button of the window, the lines «что изменится») are the server's (LESSONS 143); the cards - the title is the server's `words`, the text and the example are
 * the words of the mock (they are static, like the cards of the basis).  Pure: no React.
 */

import { tidyMoneyText } from "./money-format";

export interface RuleOption<V extends string = string> {
  value: V;
  /** The server's name of the value («от цены группы»). */
  words: string;
  /** The card of the value as the server words it (`title`, `text`, `example`); a rule whose server sends none keeps the words of the mock. */
  title?: string;
  text?: string;
  example?: string;
}

/** A change that has not started yet. */
export interface RulePending<V extends string = string> {
  value: V;
  words: string;
  from_month: string;
}

/** What the row and the window read: the same for every rule. */
export interface RuleInfo<V extends string = string> {
  /** false: nothing is chosen yet (only the basis of the pay has this state). */
  chosen: boolean;
  value: V | null;
  words: string | null;
  pending: RulePending<V> | null;
  /** The whole line of the row: «От цены ученика · действует с самого начала». */
  since_line: string;
  pending_line: string | null;
  cancel_label: string | null;
  options: RuleOption<V>[];
  /** The sentence of the window of a change (the rules without a block «что изменится»); "" while the window has its own block. */
  change_text: string;
  /** The main button of the window, ready: «Изменить с 1 января». */
  change_button: string;
  /** The change acts at once (it does not wait for the next month). */
  immediate: boolean;
  /** The words of the window the server sends with the rule (`current_line`, `modal_title`, `example_line`, `same_reason`); null: the rule has none and the screen keeps its own. */
  now_line?: string | null;
  window_title?: string | null;
  intro?: string | null;
  same_reason?: string | null;
}

/** What the card of a value says: the text and the example on the numbers of the mock. */
export interface RuleCard { text: string; example: string }

/** The error of the server as the screen reads it. */
export interface RuleErrorLike { code?: string | null; detail?: unknown; message?: string }

export const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The options of a rule in the order of the mock; an option the server did not send is not drawn. */
export function orderedRuleOptions<V extends string>(options: ReadonlyArray<RuleOption<V>>, order: ReadonlyArray<V>): RuleOption<V>[] {
  return order.flatMap((value) => options.filter((option) => option.value === value));
}

const NBSP = "\u00A0";
/**
 * Э7: a sentence of the server on the new lines of the rule - non-breaking space before a dash and between a number and its word («7 учеников», «50 %»), on top of the sums of `tidyMoneyText`; a line never starts with a
 * dash and a number is never left alone at the end of a line on a phone.  Only spaces change.
 */
export function tidyRuleText<T extends string | null | undefined>(value: T): T {
  if (typeof value !== "string" || value === "") return value;
  return tidyMoneyText(value).replace(/ ([—–])/g, `${NBSP}$1`).replace(/(\d) (?=[а-яёА-ЯЁ%])/g, `$1${NBSP}`) as T;
}
