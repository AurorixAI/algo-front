/**
 * ALGO-64 «От какой цены считаем зарплату»: the rule `payroll_price_base` (`student` | `group`) of the centre and the words of its screens (the mock `artifacts/design-payroll-price-base/`, MOCK_FIX1 - the texts are exact).
 *
 * The rule and its words live on the server: the answer of `GET /org/payroll/price-base` is read field by field (a field that is not there is simply not shown); the block «что изменится» of the window is ONE more request
 * (`GET …/preview?value=`, nothing is written) and comes as the server's lines - the screen prints them in the order they came and counts nothing (LESSONS 143, 151).  The paths and the names of the fields of the answer
 * are the CONTRACT of the spec (`PAYROLL_PRICE_BASE_SPEC.md` С1, С5) read tolerantly: the reader below takes the names the spec uses and the obvious variants.  Pure: no React.
 */
import { text, type RuleCard, type RuleInfo, type RuleOption, type RulePending } from "./payroll-rule";

export type PriceBase = "student" | "group";
const NB = " ";

export const PRICE_BASE_LABEL = "От какой цены считаем зарплату";
export const PRICE_BASE_WINDOW_TITLE = "От какой цены считаем зарплату?";
export const PRICE_BASE_LOAD_FAILED = "Не удалось загрузить настройку цены для зарплаты.";
export const PRICE_BASE_OPTIONS_LEGEND = "Варианты";
/** The quiet line over the cards (MOCK_FIX1 п.1): the numbers of the example are the numbers of the two cards below. */
export const PRICE_BASE_EXAMPLE_LINE = `Пример: группа 450${NB}000, ученик платит 360${NB}000, преподаватель получает 50${NB}%`;
/** The order of the cards of the mock: «от цены ученика» first (it is the value that stands by default). */
export const PRICE_BASE_ORDER: ReadonlyArray<PriceBase> = ["student", "group"];
export const PRICE_BASE_CARDS: Record<PriceBase, RuleCard> = {
  student: {
    text: "Процент считается от того, что платит ученик. Индивидуальная цена меняет и зарплату преподавателя.",
    example: `За урок 15${NB}000${NB}сум`,
  },
  group: {
    text: "Процент считается от цены группы. Индивидуальная цена ученика зарплату преподавателя не меняет.",
    example: `За урок 18${NB}750${NB}сум`,
  },
};

const valueOf = (raw: unknown): PriceBase | null => (raw === "student" || raw === "group" ? raw : null);

interface RawOption { value?: unknown; words?: unknown; title?: unknown; text?: unknown; example?: unknown }
interface RawPending { price_base?: unknown; words?: unknown; from_month?: unknown }

/** The answer of `GET /org/payroll/price-base` (and of the write and of the cancel, the same document) as the shared reading of a rule; null when it is not a reading at all. */
export function priceBaseInfoOf(rawValue: unknown): RuleInfo<PriceBase> | null {
  const raw = rawValue as Record<string, unknown> | null | undefined;
  if (!raw || typeof raw !== "object") return null;
  const value = valueOf(raw.price_base);
  const options: RuleOption<PriceBase>[] = [];
  for (const entry of Array.isArray(raw.options) ? (raw.options as RawOption[]) : []) {
    const optionValue = valueOf(entry?.value);
    if (optionValue) options.push({ value: optionValue, words: text(entry.words), title: text(entry.title) || undefined, text: text(entry.text) || undefined, example: text(entry.example) || undefined });
  }
  const pendingRaw = raw.pending as RawPending | null | undefined;
  const pendingValue = valueOf(pendingRaw?.price_base);
  const pending: RulePending<PriceBase> | null = pendingRaw && pendingValue && text(pendingRaw.from_month) ? { value: pendingValue, words: text(pendingRaw.words), from_month: text(pendingRaw.from_month) } : null;
  const button = text(raw.change_button) || "Изменить";
  return {
    chosen: value !== null,
    value,
    words: text(raw.words) || null,
    pending,
    since_line: text(raw.since_line),
    pending_line: text(raw.pending_line) || null,
    cancel_label: text(raw.cancel_label) || null,
    options,
    change_text: text(raw.change_text),
    change_button: button,
    immediate: raw.change_immediate === true,
    now_line: text(raw.current_line) || null,
    window_title: text(raw.modal_title) || null,
    intro: text(raw.example_line) || null,
    same_reason: text(raw.same_reason) || null,
  };
}

/** The 409 of a stale write: the CURRENT reading of the setting (`detail.current`). */
export function priceBaseChangedState(error: { detail?: unknown } | null | undefined): RuleInfo<PriceBase> | null {
  const current = (error?.detail as { current?: unknown } | null | undefined)?.current;
  return priceBaseInfoOf(current);
}
export const isPriceBaseChanged = (error: { code?: string | null } | null | undefined): boolean => error?.code === "PAYROLL_PRICE_BASE_CHANGED";

/** The body of the write: the choice and what the owner SAW (the server writes only when the setting is still so). */
export function priceBaseWriteBody(value: PriceBase, info: Pick<RuleInfo<PriceBase>, "value" | "pending">) {
  return { price_base: value, expected: { price_base: info.value, pending_from: info.pending?.from_month ?? null } };
}

/** The lines of the block «что изменится» as the server sent them (`lines[]` of `GET …/preview`), each its own line; the screen counts and joins nothing.  No list - an empty one, and the window says it could not be checked. */
export function previewLinesOf(rawValue: unknown): string[] {
  const raw = rawValue as { lines?: unknown } | null | undefined;
  return raw && Array.isArray(raw.lines) ? raw.lines.map(text).filter(Boolean) : [];
}
