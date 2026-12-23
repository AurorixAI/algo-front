import { expect } from "@playwright/test";
import { Org, type GroupInfo, type StudentInfo } from "./api";
import { addDays, businessNow, isoWeekday } from "./time";

/**
 * The world of the money scenarios of the «first centre» release: the group of the centre with the price 800 000 a month («Общий месяц»), the lessons on Mon / Wed / Fri (three days a week), a student
 * who pays from `payFrom`.  Every number is counted BY HAND from the stand's day (`today()`), by the same rule the theory uses (`MONEY_ISSUED_THEORY.md`): a share of the month is
 * 800 000 x (lessons of the rest of the month) / (lessons of the whole month), rounded to a thousand.  The product's answers are only COMPARED with these numbers.
 */
export const PRICE = 800_000;
export const LESSON_WEEKDAYS = [1, 3, 5]; // Mon, Wed, Fri

export const monthStart = (day: string) => `${day.slice(0, 8)}01`;
export function monthEnd(day: string): string {
  const [y, m] = day.split("-").map(Number);
  return `${y}-${String(m).padStart(2, "0")}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}
/** The days of [from, to] that are lesson days (Mon / Wed / Fri), as ISO days. */
export function lessonDays(from: string, to: string): string[] {
  const out: string[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const [y, m, d] = day.split("-").map(Number);
    if (LESSON_WEEKDAYS.includes(isoWeekday(y, m, d))) out.push(day);
  }
  return out;
}
/** 800 000 x k / N rounded to a thousand (N = the lessons of the whole month). */
export const share = (k: number, whole: number): number => Math.round((PRICE * k) / whole / 1000) * 1000;
/** «1 урок», «2 урока», «5 уроков». */
export const lessonsWord = (n: number): string => `${n} ${n % 100 >= 11 && n % 100 <= 14 ? "уроков" : n % 10 === 1 ? "урок" : n % 10 >= 2 && n % 10 <= 4 ? "урока" : "уроков"}`;

export interface MoneyWorld {
  org: Org;
  group: GroupInfo;
  student: StudentInfo;
  membership: string;
  /** The stand's today. */
  today: string;
  /** The lesson days from today to the end of the month, and the number of lessons of the whole month. */
  rest: string[];
  whole: number;
  /** The whole rest of the month in money: 800 000 x rest / whole. */
  full: number;
  /** The recurring lesson of the group by the ISO weekday (1 Mon, 3 Wed, 5 Fri): the id the cancel and the make-up name. */
  lessonIds: Record<number, string>;
}

/**
 * Builds the world on the stand's day.  `payFrom` is «Оплата с» (a day up to 3 days before today is allowed: the accounting starts there).  The test is for a day with at least `needRest` lesson days left in the
 * month (the numbers of the theory need 4-5): on a later day it says so and does not pretend (E2E_CLOCK_AT puts the stand on an earlier day).
 */
export async function moneyWorld(label: string, opts: { payFrom?: (today: string) => string; needRest?: number } = {}): Promise<MoneyWorld> {
  const today = businessNow().date;
  const rest = lessonDays(today, monthEnd(today));
  const whole = lessonDays(monthStart(today), monthEnd(today)).length;
  if (rest.length < (opts.needRest ?? 4)) throw new Error(`NEEDS_EARLIER_DAY: ${rest.length} lesson days are left in the month from ${today}; the theory numbers need ${opts.needRest ?? 4} (start the stand earlier in the month: E2E_CLOCK_AT=YYYY-MM-DDT10:00)`);
  const org = await Org.create(label);
  const teacher = await org.addStaff("teacher", "Деньгов");
  const group = await org.createGroup({ name: `Группа ${label}`, teacherId: teacher.userId });
  await org.setGroupPrice(group.id, PRICE);
  const lessonIds: Record<number, string> = {};
  for (const dayOfWeek of LESSON_WEEKDAYS) lessonIds[dayOfWeek] = (await org.owner.api.post("/auth/org/schedule/lessons", { groupId: group.id, dayOfWeek, startTime: "23:00", endTime: "23:45", topic: "E2E" })).id;
  const from = opts.payFrom ? opts.payFrom(today) : today;
  // «Оплата с» in the past: the product charges from the first LESSON of the group; on a day without a lesson nothing is charged yet («Начнётся 08.01»), and the numbers of the theory do not hold today
  if (from < today && rest[0] !== today) throw new Error(`NEEDS_LESSON_DAY: ${today} has no lesson of the group (Mon/Wed/Fri) and «Оплата с» is ${from}: put the stand on a lesson day (E2E_CLOCK_AT=YYYY-MM-DDT10:00)`);
  if (from < today) await org.setPaymentSettings({ accounting_start_date: from });
  const student = await org.addStudent(group, "Азиз", "Каримов", undefined, from);
  const membership = await org.membershipId(student.id, group.id);
  const full = share(rest.length, whole);
  // the product's own charge of the rest of the month must be the number counted by hand
  const statement = await org.owner.api.get<any>(`/auth/org/memberships/${membership}/statement`);
  expect(statement.summary.charged, `the charge of the rest of the month (${rest.length} of ${whole} lessons) counted by hand`).toBe(full);
  return { org, group, student, membership, today, rest, whole, full, lessonIds };
}

/** The ISO weekday (1 Mon … 7 Sun) of a day. */
export function weekdayOfDay(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  return isoWeekday(y, m, d);
}
