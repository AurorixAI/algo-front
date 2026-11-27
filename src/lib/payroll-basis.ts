/**
 * PAYROLL-MONTH B1 «Основа зарплаты»: what the centre pays the teacher for - the types of the answers `GET/PUT /auth/org/payroll/basis` and the words of the screens.
 *
 * The rule and its words live on the server (LESSONS 143): the name of a basis («за все проведённые уроки»), the sentence of the window of a change (`change_text`), the lines of the row and of a waiting change
 * (`since_line`, `pending_line`) come as they are; this module only names the fields and holds the words of the MOCK (the two cards of the first choice).  The basis of a MONTH is `pay_basis` of the answer of
 * that month (a list, a calculation, a sheet, «Моя зарплата»), never the setting: November stays on its own basis after a change «с декабря».  `payout.basis` (`fresh` | `saved`) is another thing.
 */

/** `paid`: за оплаченные уроки; `held`: за все проведённые уроки. */
export type PayBasis = "paid" | "held";

export interface PayrollBasisOption {
  value: PayBasis;
  /** «за все проведённые уроки» */
  words: string;
}

/** A change that has not started yet (its line is `pending_line` of the answer: «С декабря 2026: за оплаченные уроки»). */
export interface PayrollBasisPending {
  basis: PayBasis;
  words: string;
  from_month: string;
  from_text: string;
}

/** `GET /org/payroll/basis`; `chosen: false` - nothing is chosen (`basis` / `words` / `since` are null) and the payroll does not work. */
export interface PayrollBasisInfo {
  chosen: boolean;
  basis: PayBasis | null;
  words: string | null;
  since: string | null;
  /** «с самого начала» / «с ноября 2026» - after «действует». */
  since_text: string | null;
  pending: PayrollBasisPending | null;
  current_month: string;
  change_from: string;
  /** «декабря 2026» */
  change_from_text: string;
  /** The sentence of the window of a change, ready (the server tells whether it acts at once or from the next month). */
  change_text: string;
  change_immediate: boolean;
  /** «За все проведённые уроки · действует с ноября 2026» / «Не выбрано» - the whole line of the setting. */
  since_line: string;
  /** «С декабря 2026: за оплаченные уроки»; null: nothing waits. */
  pending_line: string | null;
  /** «Отменить смену с декабря 2026»; null: nothing waits. */
  cancel_label: string | null;
  /** «Изменить можно позже в настройках.» - under the cards of the first choice. */
  step_hint: string;
  options: PayrollBasisOption[];
}

/** What the owner SAW when he chose (`expected` of `PUT /org/payroll/basis`): the server writes only if the setting is still so, otherwise 409 `PAYROLL_BASIS_CHANGED`. */
export interface PayrollBasisSeen {
  basis: PayBasis | null;
  /** "YYYY-MM" of the waiting change, null: none. */
  pending_from: string | null;
  change_immediate: boolean;
}

/** The state of the setting the owner is looking at, as `expected` of the write. */
export function seenOf(info: Pick<PayrollBasisInfo, "basis" | "pending" | "change_immediate">): PayrollBasisSeen {
  return { basis: info.basis, pending_from: info.pending?.from_month ?? null, change_immediate: info.change_immediate };
}

/** 409 `PAYROLL_BASIS_CHANGED`: the setting is not what the owner saw (another tab or owner chose, the first sheet was saved, the waiting change has started). */
export function isBasisChanged(error: { code?: string | null } | null | undefined): boolean {
  return error?.code === "PAYROLL_BASIS_CHANGED";
}

/** The CURRENT state of the setting that comes with 409 `PAYROLL_BASIS_CHANGED` (`detail.current`: the whole reading); null when the answer has none. */
export function basisChangedState(error: { detail?: unknown } | null | undefined): PayrollBasisInfo | null {
  const detail = error?.detail as { current?: PayrollBasisInfo } | null | undefined;
  return detail && typeof detail === "object" && detail.current && typeof detail.current === "object" ? detail.current : null;
}

/** The refusal of every payroll route while the centre has not chosen: 409 `PAYROLL_BASIS_REQUIRED` («Выберите, за что платите преподавателям» / for a teacher «Центр ещё не настроил расчёт зарплаты»). */
export function isBasisRequired(error: { code?: string | null } | null | undefined): boolean {
  return error?.code === "PAYROLL_BASIS_REQUIRED";
}

/** A month paid for ALL the held lessons: no unpaid lessons, no «начислить», no grey cells (the server does not send them). An answer without the field is not `held`. */
export function isHeld(month: { pay_basis?: string | null } | null | undefined): boolean {
  return month?.pay_basis === "held";
}

/** «за все проведённые уроки» -> «За все проведённые уроки» (the title of a card). */
export const sentenceCase = (words: string): string => words.charAt(0).toLocaleUpperCase("ru-RU") + words.slice(1);

// ── the first choice (frames N1 / N1m of the mock) ───────────────────────────

export const BASIS_STEP_TITLE = "Как вы платите преподавателям?";
export const BASIS_STEP_LEDE = "Выберите один раз — от этого зависит весь расчёт зарплаты.";
export const BASIS_STEP_BUTTON = "Продолжить";
export const BASIS_STEP_WHY = "Выберите один из вариантов";
export const BASIS_STEP_FAILED = "Не удалось загрузить варианты.";

/** What each choice means and one example on the numbers of the mock (450 000 per month, 50 %, divisor 12: a lesson of a student is 18 750). */
export const BASIS_CARDS: Record<PayBasis, { text: string; example: string }> = {
  held: {
    text: "Преподаватель получает за каждого ученика на проведённом уроке, оплатил ученик или нет. Долги учеников на зарплату не влияют.",
    example: "Урок, 9 учеников: 9 × 18\u00a0750 = 168\u00a0750\u00a0сум",
  },
  paid: {
    text: "Преподаватель получает только за учеников, у которых урок оплачен. За должника начислится, когда он оплатит.",
    example: "9 учеников, один не оплатил: 8 × 18\u00a0750 = 150\u00a0000\u00a0сум",
  },
};

/** The order of the cards of the mock: «за все проведённые» first. */
export const BASIS_ORDER: ReadonlyArray<PayBasis> = ["held", "paid"];

// ── the setting «Настройки → Зарплата» (frames H2 / H2o) ─────────────────────

export const BASIS_LABEL = "За что платим преподавателю";
export const BASIS_CHANGE_BUTTON = "Изменить…";
export const BASIS_PICK_BUTTON = "Выбрать…";
/** The window of a choice that has not been made yet: the main button. */
export const BASIS_PICK_PRIMARY = "Выбрать";
export const BASIS_KEEP_BUTTON = "Оставить как сейчас";
export const BASIS_PICK_OTHER = "Выберите другой вариант";
/** The legend of the cards inside the window (the window itself carries the title once). */
export const BASIS_OPTIONS_LEGEND = "Варианты";
export const BASIS_WINDOW_TITLE = "За что платим преподавателю?";
export const BASIS_CANCEL_PENDING = "Отменить";
export const BASIS_LOAD_FAILED = "Не удалось загрузить основу зарплаты.";

/** «Сейчас выбрано: За все проведённые уроки · действует с самого начала» - what is chosen now, on the step after a refusal (the part after the colon is the server's `since_line`). */
export const basisChosenNowLine = (sinceLine: string): string => `Сейчас выбрано: ${sinceLine}`;

/** «Сейчас: за все проведённые уроки» - the line under the title of the window. */
export const basisNowLine = (words: string | null): string => (words ? `Сейчас: ${words}` : "Сейчас: не выбрано");

/** The main button of the window: «Изменить с декабря 2026» (the month of the server's `change_from_text`); a change that acts at once: «Изменить»; nothing chosen yet: «Выбрать». */
export function basisChangeButton(info: Pick<PayrollBasisInfo, "chosen" | "change_immediate" | "change_from_text">): string {
  if (!info.chosen) return BASIS_PICK_PRIMARY;
  return info.change_immediate ? "Изменить" : `Изменить с ${info.change_from_text}`;
}
