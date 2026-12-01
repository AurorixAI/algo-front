import { test, expect } from "../support/fixtures";
import { Org } from "../support/api";
import { businessNow } from "../support/time";
import { seedSheet } from "../support/payroll-seed";
import { expectNoHorizontalScroll, money } from "../support/ui";

/**
 * Money-1 V8 (Ф2) / TEACHER-PAYROLL step 1: «Моя зарплата» of a teacher - the list (the card of the current month «Предварительно», the past months) and the profile of a month (the sum, what is paid, what is left to receive).
 * No prices and no debts of students on the screen; the owner has no such page (redirect), the API answers 403 to him.
 */
let org: Org;
test.beforeAll(async () => {
  org = await Org.create("Моя зарплата");
  // B1: the payroll does not work until the centre has chosen what it pays for; this scenario is about the rule «за оплаченные уроки»
  await org.setPayrollBasis("paid");
});

const pastMonth = (date: string) => {
  const [year, month] = date.split("-").map(Number);
  return month === 1 ? `${year - 1}-12` : `${year}-${String(month - 1).padStart(2, "0")}`;
};

test("teacher: a saved month of the owner is in «Прошлые месяцы» with «К выплате», the current month is «Предварительно»; no prices, no debts; a phone has no sideways scroll @mobile", async ({ signIn }) => {
  const teacher = await org.addStaff("teacher", "Зарплатов");
  const past = pastMonth(businessNow().date);
  seedSheet(org.owner.userId, teacher.userId, `${past}-01`, 300000);
  const page = await signIn(teacher);
  await page.goto("/teacher/payroll");

  await expect(page.getByRole("heading", { level: 1, name: "Моя зарплата" })).toBeVisible();
  const card = page.getByTestId("my-month-card");
  await expect(card).toBeVisible();
  await expect(page.getByTestId("my-month-chip")).toHaveText("Предварительно");
  const row = page.getByTestId("my-month-row").first();
  await expect(row).toContainText(money(300000));
  await expect(row).toContainText("К выплате");

  await row.click();
  await expect(page.getByTestId("my-profile-chip")).toHaveText("Сохранена");
  await expect(page.getByTestId("my-profile-total")).toContainText(money(300000));
  await expect(page.getByTestId("my-profile-balance")).toContainText("Осталось получить");
  await expect(page.getByTestId("my-payroll")).not.toContainText(/цена|долг/i);
  await expectNoHorizontalScroll(page);

  await page.getByTestId("my-profile-back").click();
  await expect(page.getByTestId("my-month-chip")).toHaveText("Предварительно");
});

test("the owner has no «Моя зарплата»: the page sends him away, the API answers 403; the teacher reads only his own months", async ({ signIn }) => {
  const teacher = await org.addStaff("teacher", "Своёв");
  await expect(org.owner.api.get("/auth/org/me/payroll/months")).rejects.toMatchObject({ status: 403 });
  const months = await teacher.api.get("/auth/org/me/payroll/months");
  expect(months.items[0].month).toBe(businessNow().date.slice(0, 7));
  const page = await signIn(org.owner);
  await page.goto("/teacher/payroll");
  await expect(page).not.toHaveURL(/\/teacher\/payroll/);
});
