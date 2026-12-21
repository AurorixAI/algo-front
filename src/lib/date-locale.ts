/**
 * The ONE place that turns an instant into the words of a date for a person (UZ_SPEC §7, §10 п. 9).
 * Russian: `Intl.DateTimeFormat("ru-RU")` as before, byte for byte.
 * Uzbek: our own tables, no `Intl` for words: «15-dekabr, dushanba», «2026-yil 15-dekabr», «15.12.2026», «13:55».
 * The names come from `ru-calendar.ts` (the same arrays, translated at build time).
 */
import { LANG } from "./lang";
import { MONTHS_NOMINATIVE, MONTHS_SHORT_DATE, WEEKDAYS_LONG, WEEKDAYS_SHORT } from "./ru-calendar";

const NUMERIC_PARTS = ["year", "month", "day", "hour", "minute"] as const;
const EN_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function formatDateIntl(instant: Date, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  if (LANG !== "uz") return new Intl.DateTimeFormat("ru-RU", { timeZone, ...options }).format(instant);
  return formatUz(instant, timeZone, options);
}

function formatUz(instant: Date, timeZone: string, options: Intl.DateTimeFormatOptions): string {
  // Numbers only: the words are ours.
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
  }).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const n = Object.fromEntries(NUMERIC_PARTS.map((key) => [key, Number(get(key))])) as Record<(typeof NUMERIC_PARTS)[number], number>;
  const weekday = Math.max(0, EN_WEEKDAYS.indexOf(get("weekday")));
  const two = (value: number) => String(value).padStart(2, "0");

  const day = options.day === "2-digit" ? two(n.day) : String(n.day);
  const textual = options.month === "long" || options.month === "short";
  const chunks: string[] = [];
  let date = "";
  if (textual) {
    const name = (options.month === "short" ? MONTHS_SHORT_DATE : MONTHS_NOMINATIVE)[n.month - 1];
    date = options.day ? `${day}-${name}` : name;
    if (options.year) date = `${n.year}-yil ${date}`;
  } else if (options.month || options.day) {
    date = [options.day ? day : "", options.month ? (options.month === "2-digit" ? two(n.month) : String(n.month)) : ""].filter(Boolean).join(".");
    if (options.year) date += `.${n.year}`;
  } else if (options.year) {
    date = String(n.year);
  }
  if (date) chunks.push(date);
  if (options.weekday) chunks.push((options.weekday === "long" ? WEEKDAYS_LONG : WEEKDAYS_SHORT)[weekday]);
  if (options.hour || options.minute) chunks.push(`${two(n.hour)}:${two(n.minute)}`);
  return chunks.join(", ");
}
