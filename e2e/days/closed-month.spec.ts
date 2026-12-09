import { test, expect } from "../support/fixtures";
import { Org } from "../support/api";
import { travel } from "../support/clock";
import { dmy, expectNoHorizontalScroll, fillDate, moneyPattern, toast } from "../support/ui";
import { TUE_THU, holdLesson, lessonOn, weekly } from "./days-support";

/**
 * LEDGER-FREEZE, the refusal «месяц закрыт» with the REAL server (pack 5): the owner saves the sheet of a teacher AFTER the end of the month, then puts a price of the group into that month
 * with a past day - the server refuses with 409 `PERIOD_CLOSED` (one sentence for every write of a money rule), the window prints it as it came and keeps «Сохранить» off, the link
 * «Открыть ведомость» leads to the sheet of THIS teacher and THIS month, «Переоткрыть месяц» opens it, the same price is saved and the sheet says its data moved.
 *
 * The stand clock only goes forward, and this project goes in the order of the dates: the file is named so that it runs BEFORE `days.spec.ts` (the first date there is May 2030), its month is
 * October 2028 (1st is a Sunday, 31 days), a month of its own that no other scenario of the project uses.
 *
 * THE NUMBERS (by hand, BEFORE the run).  Group «Т/Ч»: Tue + Thu 14:00; the price of the group 600 000 from 01.09 (the student has no individual price: the price of the student is the price of the
 * group); the rate of the teacher 50 % («Группа»); the divisor 12; the rule of the centre «за проведённые уроки» (held).  The first Tuesday is 03.10, the first Thursday 05.10: both lessons are held
 * (the student is present at both).   Sheet of October = 600 000 x 50 % x 2 / 12 = 300 000 x 2 / 12 = 50 000.
 * The price of the group 700 000 from 01.10 (the first day of the closed month = the first day of the period of the student: a running period is charged by the price of ITS FIRST DAY, so a price from
 * 03.10 would reach the NEXT period only and move no sheet - the server rightly does not refuse it; the first run of this file found it): both lessons are priced 700 000: 700 000 x 50 % x 2 / 12 = 350 000 x 2 / 12 = 58 333.33 -> 58 333 (the line is rounded to the sum).
 * After the reopening and the save of the price the sheet is stale: «Зарплата изменилась на +8 333 сум» (58 333 - 50 000 = 8 333).
 * The sheet is saved on Fri 03.11.2028 (the month is over): «она уже сохранена 03.11.2028»; the teacher is «Закрытов У.» (last name + the initial of «Учитель»); the month «октябрь 2028».
 */
test.beforeAll(({}, info) => {
  if (info.config.workers !== 1) throw new Error(`the days project runs in ONE thread (workers=${info.config.workers}): the stand clock only goes forward - run it through e2e/scripts/run.mjs (E2E_DAYS=1)`);
});

const SENTENCE = "Это изменение меняет зарплату за октябрь 2028 (Закрытов У.), а она уже сохранена 03.11.2028. Сначала переоткройте месяц — это делает владелец или администратор с доступом к деньгам.";
const plain = (text: string) => text.replace(/ /g, " ").replace(/\s+/g, " ").trim();

test("the closed month: a backdated price of the group is refused in the words of the server, the link leads to the sheet, «Переоткрыть месяц», the same price is saved, the sheet says «данные изменились»", async ({ signIn }) => {
  test.setTimeout(300_000);
  await travel.toDate("2028-10-01", "10:00");
  const org = await Org.create("Закрытый месяц");
  await org.setPayrollBasis("held");
  const teacher = await org.addStaff("teacher", "Закрытов");
  const group = await org.createGroup({ name: "Т/Ч", teacherId: teacher.userId });
  await org.setGroupPrice(group.id, 600_000, { validFrom: "2028-09-01" });                // 600 000 from 01.09
  await org.setPayrollRate(teacher.userId, { group: "50" }, "2028-10");
  const slots = await weekly(org, group, TUE_THU);
  const student = await org.addStudent(group, "Тимур", "Месячный", undefined, "2028-10-01");

  // --- the two first lessons of the month are held: Tue 03.10 and Thu 05.10 (the clock is after 14:45 of the day: the finish opens 15 minutes before the end)
  for (const [weekday, date] of [[2, "2028-10-03"], [4, "2028-10-05"]] as const) {
    await travel.toDate(date, "15:00");
    await holdLesson(teacher, lessonOn(group, slots[weekday], date), [student]);
  }

  // --- the month is over: Fri 03.11, the owner calculates and SAVES the sheet of the teacher (the month is closed by the saving)
  await travel.toDate("2028-11-03", "10:00");
  const page = await signIn(org.owner);
  await page.goto("/owner/payroll?month=2028-10");
  await page.getByRole("button", { name: "Рассчитать всех" }).click();
  const preview = page.getByRole("region", { name: "Предпросмотр расчёта" });
  await expect(preview).toBeVisible();
  await expect(preview.getByTestId("payroll-total")).toContainText(new RegExp(`${moneyPattern(50_000)}\\s*сум`));      // 600 000 x 50 % x 2 / 12
  await preview.getByRole("button", { name: "Сохранить" }).click();
  // the other lessons of the schedule (Tue / Thu of October) are not marked - the window asks first (they do not go into the pay: the sum stays 50 000); «Сохранить и закрыть месяц» closes it
  const unmarked = page.getByRole("dialog", { name: "Сохранить с уроками без отметки?" });
  await expect(unmarked).toBeVisible();
  await unmarked.getByRole("button", { name: "Сохранить и закрыть месяц" }).click();
  await expect(toast(page, "Ведомость сохранена · версия 1")).toBeVisible();
  const sheets = await org.owner.api.get("/auth/org/payroll/sheets", { month: "2028-10" });
  const sheet = sheets.find((item: any) => item.teacher_id === teacher.userId);
  expect(sheet.total_amount).toBe(50_000);

  // --- the window of the price of the group: 700 000 from 01.10 (the first day of the closed month)
  const openWindow = async () => {
    await page.goto(`/owner/payments/prices?group=${group.id}`);
    await page.locator(`[data-group-id="${group.id}"]`).getByRole("button", { name: "Изменить цену" }).click();
    const dialog = page.getByRole("dialog", { name: "Изменить цену группы" });
    await dialog.getByLabel("Цена в месяц").fill("700000");
    await fillDate(dialog.getByLabel("Действует с"), "2028-10-01");
    return dialog;
  };
  let dialog = await openWindow();
  const plate = dialog.getByTestId("closed-month-notice");
  await expect(plate).toBeVisible();
  // the words of the server, whole, as they came - visible at once (no opening, no scrolling)
  expect(plain(await plate.getByTestId("closed-month-message").innerText())).toBe(SENTENCE);
  await expect(dialog.getByRole("button", { name: "Сохранить" })).toBeDisabled();
  const link = plate.getByRole("link", { name: "Открыть ведомость" });
  await expect(link).toHaveAttribute("href", `/owner/payroll/${sheet.id}`);
  await expectNoHorizontalScroll(page);

  // the server itself refuses the write, with the code and the words of the plate - and nothing is written
  const refused: any = await org.owner.api.put(`/auth/org/groups/${group.id}/price`, { amount: 700_000, valid_from: "2028-10-01", note: "Проверка" }).then(() => null, (error: unknown) => error);
  expect(refused?.status).toBe(409);
  expect(refused?.detail).toMatchObject({ code: "PERIOD_CLOSED", month: "2028-10", can_reopen: true, teacherId: teacher.userId, teacherName: "Закрытов У.", closedOn: "2028-11-03", sheetId: sheet.id });
  expect(plain(refused.detail.message)).toBe(SENTENCE);
  expect((await org.owner.api.get(`/auth/org/groups/${group.id}/prices`)).current).toMatchObject({ amount: 600_000 });

  // --- the link leads to the sheet of THIS teacher and THIS month; «Переоткрыть месяц» opens it
  await link.click();
  await expect(page).toHaveURL(new RegExp(`/owner/payroll/${sheet.id}$`));
  await expect(page.getByRole("main").getByRole("heading", { level: 1 })).toContainText("Закрытов");
  await expect(page.getByRole("main")).toContainText(/октябр[ья]\s*2028/i);
  await page.getByRole("button", { name: "Переоткрыть месяц" }).click();
  const reopen = page.getByRole("dialog", { name: "Переоткрыть месяц?" });
  await reopen.getByLabel("Причина (обязательно)").fill("Исправляем цену группы за октябрь");
  await reopen.getByRole("button", { name: "Переоткрыть месяц" }).click();
  await expect(toast(page, "Месяц переоткрыт")).toBeVisible();

  // --- the same price is saved now: 700 000 from 01.10
  dialog = await openWindow();
  await expect(dialog.getByTestId("closed-month-notice")).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Сохранить" })).toBeEnabled();
  await dialog.getByRole("button", { name: "Сохранить" }).click();
  await expect(toast(page, "Цена группы изменена")).toBeVisible();
  expect((await org.owner.api.get(`/auth/org/groups/${group.id}/prices`)).current).toMatchObject({ amount: 700_000, valid_from: "2028-10-01" });
  expect(dmy("2028-10-01")).toBe("01.10.2028");

  // --- the sheet: the data moved (58 333 - 50 000 = +8 333), the saved sum is still 50 000 until the owner saves the new one
  await page.goto(`/owner/payroll/${sheet.id}`);
  await expect(page.getByTestId("sheet-todo")).toContainText("Зарплата изменилась на");
  await expect(page.getByTestId("sheet-todo")).toContainText(new RegExp(`\\+${moneyPattern(8_333)}\\s*сум`));
  const after = (await org.owner.api.get("/auth/org/payroll/sheets", { month: "2028-10" })).find((item: any) => item.teacher_id === teacher.userId);
  expect([after.total_amount, after.stale]).toEqual([50_000, true]);
});
