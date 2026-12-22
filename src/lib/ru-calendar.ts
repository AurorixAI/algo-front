// The Russian names of the months: THE one list of each form (WAVE E, DUP-2).  Thirteen copies of the same twelve words were spread over the lib;
// each form has one name here.  Pure: the only import is the language of the build.
import { LANG } from "./lang";

/** «январь» ... «декабрь»: the month in a sentence («за октябрь»). */
export const MONTHS_NOMINATIVE = [
  "январь", "февраль", "март", "апрель", "май", "июнь",
  "июль", "август", "сентябрь", "октябрь", "ноябрь", "декабрь",
] as const;

/** «январе» ... «декабре»: after «в» («в ноябре»); the same order as `MONTHS_NOMINATIVE`. */
export const MONTHS_PREPOSITIONAL = [
  "январе", "феврале", "марте", "апреле", "мае", "июне",
  "июле", "августе", "сентябре", "октябре", "ноябре", "декабре",
] as const;

/** «в ноябре»-form of a month named in the nominative («ноябрь»), or undefined when the text is not a month name. */
export function monthPrepositional(nominative: string): string | undefined {
  const index = (MONTHS_NOMINATIVE as readonly string[]).indexOf(nominative.toLowerCase());
  return index < 0 ? undefined : MONTHS_PREPOSITIONAL[index];
}

/** «Январь» ... «Декабрь»: the title of a calendar or a month switcher. */
export const MONTHS_NOMINATIVE_CAP = [
  "Январь", "Февраль", "Март", "Апрель", "Май", "Июнь",
  "Июль", "Август", "Сентябрь", "Октябрь", "Ноябрь", "Декабрь",
] as const;

/** «января» ... «декабря»: after a day number («22 октября»). */
export const MONTHS_GENITIVE = [
  "января", "февраля", "марта", "апреля", "мая", "июня",
  "июля", "августа", "сентября", "октября", "ноября", "декабря",
] as const;

/** «янв» ... «мая» ... : a short month beside a day number («5 мая»): May is «мая», as in a date. */
export const MONTHS_SHORT_DATE = ["янв", "фев", "мар", "апр", "мая", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"] as const;

/** «воскресенье» ... «суббота»: index 0 is Sunday, as `Date#getDay`. */
export const WEEKDAYS_LONG = ["воскресенье", "понедельник", "вторник", "среда", "четверг", "пятница", "суббота"] as const;

/** «вс» ... «сб»: the short weekday of a date line (index 0 is Sunday). */
export const WEEKDAYS_SHORT = ["вс", "пн", "вт", "ср", "чт", "пт", "сб"] as const;

/** The same short names for a TITLE of a period («май 2026»): May is «май». */
export const MONTHS_SHORT_TITLE = ["янв", "фев", "мар", "апр", "май", "июн", "июл", "авг", "сен", "окт", "ноя", "дек"] as const;

/**
 * «сентябрь» / «Сентябрь 2025»: a month `YYYY-MM` in a sentence (the year only when it is not the year of `today`, the business date; `capitalized` for the start of a sentence).
 * A leaf function: the money texts of the effects, of the closed month and of the decisions all name a month this one way.
 */
export function monthLabel(month: string, today: string, capitalized = false): string {
  const [year, number] = month.split("-");
  const name = MONTHS_NOMINATIVE[Number(number) - 1] ?? month;
  const text = year && year !== today.slice(0, 4) ? withYearLabel(name, year) : name;
  return capitalized ? text.charAt(0).toLocaleUpperCase("ru-RU") + text.slice(1) : text;
}

/**
 * A day and a month as a person writes them: «22 октября» (`short`: «22 окт»), in Uzbek «22-oktyabr» (the day with a
 * hyphen, the month in the nominative).  The ONE place that knows the order and the form; the callers pass numbers.
 */
export function dayMonthLabel(day: number | string, month: number, form: "long" | "short" = "long"): string {
  if (LANG === "uz") return `${day}-${(form === "short" ? MONTHS_SHORT_DATE : MONTHS_NOMINATIVE)[month - 1]}`;
  return `${day} ${(form === "short" ? MONTHS_SHORT_DATE : MONTHS_GENITIVE)[month - 1]}`;
}

/** A text with a year: «22 октября 2026», in Uzbek «2026-yil 22-oktyabr» (the year comes first). */
export function withYearLabel(text: string, year: number | string): string {
  return LANG === "uz" ? `${year}-yil ${text}` : `${text} ${year}`;
}

/** The title of a calendar, a journal, a month switcher: «Декабрь 2026», in Uzbek «2026-yil dekabr». */
export function monthTitle(month: number, year: number | string): string {
  return withYearLabel((LANG === "uz" ? MONTHS_NOMINATIVE : MONTHS_NOMINATIVE_CAP)[month - 1] ?? String(month), year);
}
