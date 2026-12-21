/**
 * The words of a date in Uzbek (UZ_SPEC §7, §10 п. 9): our own tables, no `Intl` at all.
 * «15-dekabr, dushanba», «2026-yil 15-dekabr», «15.12.2026», «13:55».  The Russian build never calls this: it keeps
 * `Intl.DateTimeFormat("ru-RU")` in `business-time.ts`, byte for byte.  The names are the messages of `ru-calendar.ts`
 * (the same arrays, translated at build time).  The business zone has no daylight saving, so a fixed offset is exact.
 */
import { MONTHS_NOMINATIVE, MONTHS_SHORT_DATE, WEEKDAYS_LONG, WEEKDAYS_SHORT } from "./ru-calendar";

/** `offsetMinutes`: the zone's distance from UTC (the business zone: 300; a calendar day at UTC noon: 0). */
export function formatDateUz(instant: Date, offsetMinutes: number, options: Intl.DateTimeFormatOptions): string {
  const local = new Date(instant.getTime() + offsetMinutes * 60_000);
  const year = local.getUTCFullYear();
  const month = local.getUTCMonth() + 1;
  const dayNumber = local.getUTCDate();
  const weekday = local.getUTCDay();
  const two = (value: number) => String(value).padStart(2, "0");

  const day = options.day === "2-digit" ? two(dayNumber) : String(dayNumber);
  const chunks: string[] = [];
  let date = "";
  if (options.month === "long" || options.month === "short") {
    const name = (options.month === "short" ? MONTHS_SHORT_DATE : MONTHS_NOMINATIVE)[month - 1];
    date = options.day ? `${day}-${name}` : name;
    if (options.year) date = `${year}-yil ${date}`;
  } else if (options.month || options.day) {
    date = [options.day ? day : "", options.month ? (options.month === "2-digit" ? two(month) : String(month)) : ""].filter(Boolean).join(".");
    if (options.year) date += `.${year}`;
  } else if (options.year) {
    date = String(year);
  }
  if (date) chunks.push(date);
  if (options.weekday) chunks.push((options.weekday === "long" ? WEEKDAYS_LONG : WEEKDAYS_SHORT)[weekday]);
  if (options.hour || options.minute) chunks.push(`${two(local.getUTCHours())}:${two(local.getUTCMinutes())}`);
  return chunks.join(", ");
}
