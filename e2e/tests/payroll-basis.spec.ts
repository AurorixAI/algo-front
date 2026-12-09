import { test, expect } from "../support/fixtures";
import { Org, runLesson } from "../support/api";
import { businessNow, payrollLine } from "../support/time";
import { groupedDigits } from "../support/ui";

/**
 * PAYROLL-MONTH B1 «Основа зарплаты», the whole way of a centre that has not chosen yet (written for the stage walk; NOT run by the executor):
 *   no basis -> the owner sees the step «Как вы платите преподавателям?» and the teacher the sentence of the centre -> «за все проведённые уроки» -> the list says so under the title ->
 *   the calculation has no column «Без оплаты» and no «не оплачено», the student who never paid is in the sum -> save -> the setting says the choice and since when ->
 *   the window of a change says «со следующего месяца» (the server's words) -> the waiting change is a line with «Отменить» -> the month in work is still «за все проведённые уроки».
 * The expectation is the formula of the partner, counted independently:  line = round_half_up( price x percent / 100 x lessons / 12 ).
 */
let org: Org;
test.beforeAll(async () => {
  org = await Org.create("Основа зарплаты");
});

const HELD = "за все проведённые уроки";
const PAID = "за оплаченные уроки";

test("no basis: the step and the sentence -> held -> the list and the calculation without «не оплачено» -> the setting and its window -> a waiting change -> the month stays held", async ({ signIn }) => {
  const month = businessNow().date.slice(0, 7);
  const teacher = await org.addStaff("teacher", "Основин");
  const group = await org.createGroup({ name: "Группа О1", teacherId: teacher.userId, lessonType: "group" });
  await org.setGroupPrice(group.id, 600000);
  await org.setPayrollRate(teacher.userId, { group: "50" });
  const paidStudent = await org.addStudent(group, "Анвар", "Платящий");
  const debtor = await org.addStudent(group, "Эльдар", "Должник", { amount: 450000, reason: "Рассрочка" });
  await org.pay(paidStudent.id, 600000);
  const lesson = await org.createLessonStartingNow(group.id);
  await runLesson(teacher, lesson, { records: { [paidStudent.id]: "present", [debtor.id]: "present" }, complete: true });
  const held = payrollLine(600000, "50", 1) + payrollLine(450000, "50", 1);
  const paid = payrollLine(600000, "50", 1);

  // --- no basis: the server refuses every payroll route (409), the owner's page is the step, the teacher's page the sentence
  await expect(org.owner.api.get(`/auth/org/payroll/months/${month}`)).rejects.toMatchObject({ status: 409 });
  const ownerPage = await signIn(org.owner);
  await ownerPage.goto(`/owner/payroll?month=${month}`);
  const step = ownerPage.getByTestId("basis-step");
  await expect(step.getByRole("heading", { name: "Как вы платите преподавателям?" })).toBeVisible();
  await expect(step.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect(step.getByRole("button", { name: "Продолжить" })).toBeDisabled();
  await expect(step).toContainText("Изменить можно позже в настройках.");
  await expect(ownerPage.getByTestId("month-list")).toHaveCount(0);
  const teacherPage = await signIn(teacher);
  await teacherPage.goto("/teacher/payroll");
  await expect(teacherPage.getByTestId("my-payroll-not-configured")).toHaveText("Центр ещё не настроил расчёт зарплаты");

  // --- the choice: «за все проведённые уроки»; the page shows the list and says what the month is paid for
  await step.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  await step.getByRole("button", { name: "Продолжить" }).click();
  await expect(ownerPage.getByTestId("month-list")).toBeVisible();
  await expect(ownerPage.getByTestId("basis-step")).toHaveCount(0);
  await expect(ownerPage.getByTestId("payroll-basis-words")).toHaveText(`· ${HELD}`);
  const basis = await org.owner.api.get("/auth/org/payroll/basis");
  expect(basis).toMatchObject({ chosen: true, basis: "held", words: HELD });

  // --- the calculation: the student who never paid is in the sum; no column «Без оплаты», no box «начислить», no «не оплачено»
  await ownerPage.getByRole("button", { name: "Рассчитать всех" }).click();
  const preview = ownerPage.getByRole("region", { name: "Предпросмотр расчёта" });
  await expect(preview.getByTestId("payroll-total")).toContainText(groupedDigits(held));
  await expect(preview.getByRole("columnheader", { name: /^Без оплаты/ })).toHaveCount(0);
  await expect(preview.getByRole("checkbox")).toHaveCount(0);
  await expect(preview).not.toContainText(/не оплачен|неоплачен|без оплаты|начислить/i);
  await ownerPage.getByRole("button", { name: "Сохранить" }).first().click();
  await expect(ownerPage.getByTestId("month-list")).toContainText("Сохранено");

  // --- the saved sheet: its own words under the title, still no «начислить»; the server's sum is the screen's
  const sheetsOfMonth = await org.owner.api.get("/auth/org/payroll/sheets", { month });
  expect(sheetsOfMonth).toHaveLength(1);
  expect(sheetsOfMonth[0]).toMatchObject({ pay_basis: "held", pay_basis_words: HELD, total_amount: held });
  await ownerPage.goto(`/owner/payroll/${sheetsOfMonth[0].id}`);
  await expect(ownerPage.getByTestId("payroll-basis-words")).toHaveText(HELD);      // the sheet: a quiet line of its own under the first one (pack 4, LESSONS 146)
  await expect(ownerPage.getByRole("columnheader", { name: /^Без оплаты/ })).toHaveCount(0);
  await expect(ownerPage.getByTestId("payroll-total")).toContainText(groupedDigits(held));

  // --- the setting: what is chosen and since when; the window says the server's sentence (a sheet is saved: from the next month)
  await ownerPage.goto("/owner/settings?section=payroll");
  await expect(ownerPage.getByTestId("basis-row")).toHaveText("За все проведённые уроки · действует с самого начала");
  await expect(ownerPage.locator("#payroll-divisor")).toHaveValue("12");
  // the first sheet is saved: the setting is read again (it was «сразу» before) - now a change acts from the next month and the server says so
  const afterSheet = await org.owner.api.get("/auth/org/payroll/basis");
  expect(afterSheet.change_immediate).toBe(false);
  expect(afterSheet.change_text).toContain(`с ${afterSheet.change_from_text}`);
  await ownerPage.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
  const changeWindow = ownerPage.getByRole("dialog", { name: "За что платим преподавателю?" });
  await expect(changeWindow.getByTestId("basis-change-text")).toHaveText(afterSheet.change_text);
  const submit = changeWindow.getByRole("button", { name: /^Изменить с / });
  await expect(submit).toBeDisabled();
  await changeWindow.getByRole("radio", { name: /^За оплаченные уроки/ }).check();
  await submit.click();
  // the consequence on the screen first: the request of the window is done when the waiting line is shown
  await expect(ownerPage.getByTestId("basis-pending")).toBeVisible();
  const waiting = await org.owner.api.get("/auth/org/payroll/basis");
  expect(waiting.pending).toMatchObject({ basis: "paid", words: PAID });
  await expect(ownerPage.getByTestId("basis-pending")).toContainText(waiting.pending_line);
  await expect(ownerPage.getByTestId("basis-row")).toHaveText("За все проведённые уроки · действует с самого начала");

  // --- the month in work is still «за все проведённые уроки» and the sum is the same
  await ownerPage.goto(`/owner/payroll?month=${month}`);
  await expect(ownerPage.getByTestId("payroll-basis-words")).toHaveText(`· ${HELD}`);
  const overview = await org.owner.api.get(`/auth/org/payroll/months/${month}`);
  expect(overview).toMatchObject({ pay_basis: "held", pay_basis_words: HELD });
  expect(paid).toBeLessThan(held);   // sanity of the oracle: the debtor's lesson is what `held` adds

  // --- «Отменить смену с …» withdraws the waiting change by its own call: the waiting line goes, the value in force stays
  await ownerPage.goto("/owner/settings?section=payroll");
  await ownerPage.getByRole("button", { name: waiting.cancel_label }).click();
  await expect(ownerPage.getByTestId("basis-pending")).toHaveCount(0);
  expect((await org.owner.api.get("/auth/org/payroll/basis")).pending).toBeNull();
});
