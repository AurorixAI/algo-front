import { test, expect } from "../support/fixtures";
import { Org, runLesson } from "../support/api";
import { businessNow } from "../support/time";
import { expectNoHorizontalScroll, pickOption } from "../support/ui";

/**
 * TEACHER-PAYROLL step 2 «Сообщить о неточности», the whole way on the real stack (written for the lead's run; NOT run by the executor):
 *   the teacher held a lesson -> «Моя зарплата» -> the month -> «Нашли неточность? Сообщить центру» (the focus is on the choice of the lesson) -> the lesson + the text -> «Отправить» -> the short mark «замечание отправлено»
 *   under the lesson and the block «Замечания · 1» («Замечание отправлено ДД.ММ») ->
 *   the owner: the row of the teacher says «1 замечание ›» -> the window «Замечания преподавателя» says the lesson and «Сейчас в зарплате: …», one line of actions («Разобрано» · «Добавить ответ») -> «Добавить ответ» opens the field,
 *   «Разобрано» becomes the main button -> the reply + «Разобрано» -> the card goes to the folded closed ones, the counter is gone WITHOUT reloading the page ->
 *   the teacher reads «Разобрано ДД.ММ» and the reply of the centre in the block «Замечания · 1»; under the lesson only «замечание разобрано».
 * The server needed: auth-service-tp on c29d087 (branch teacher-payroll-remarks) with the migration rm1a2b3c4d5e applied.  The same way at a phone width (@mobile).
 */
const TEXT = "Урок был, но в расчёте его, кажется, нет — проверьте, пожалуйста";
const REPLY = "Проверили: урок в расчёте";

/** One group stands open by itself (the screen opens a single group), several are folded: press the row only when it is folded - a blind press would fold the single open one. */
async function openFirstGroup(page: import("@playwright/test").Page) {
  const toggle = page.getByTestId("my-group-toggle").first();
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
}

async function wholeWay(org: Org, signIn: (s: import("../support/api").Session) => Promise<import("@playwright/test").Page>, phone: boolean) {
  const month = businessNow().date.slice(0, 7);
  const teacher = await org.addStaff("teacher", phone ? "Замечаев М" : "Замечаев");
  const group = await org.createGroup({ name: phone ? "Группа З2" : "Группа З1", teacherId: teacher.userId, lessonType: "group" });
  await org.setGroupPrice(group.id, 600000);
  await org.setPayrollRate(teacher.userId, { group: "50" });
  const student = await org.addStudent(group, "Анвар", "Платящий");
  await org.pay(student.id, 600000);
  const lesson = await org.createLessonStartingNow(group.id);
  await runLesson(teacher, lesson, { records: { [student.id]: "present" }, complete: true });

  // --- the teacher: the profile of the current month, the window, the send
  const teacherPage = await signIn(teacher);
  await teacherPage.goto("/teacher/payroll");
  await teacherPage.getByTestId("my-month-card").click();
  await expect(teacherPage.getByTestId("my-profile-summary")).toBeVisible();
  await expect(teacherPage.getByTestId("my-remark-line")).toHaveText("Нашли неточность? Сообщить центру");
  await teacherPage.getByTestId("my-remark-link").click();
  const dialog = teacherPage.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Сообщить о неточности" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Отправить" })).toBeDisabled();
  await expect(teacherPage.getByTestId("my-remark-lesson")).toBeFocused();
  await pickOption(teacherPage, teacherPage.getByTestId("my-remark-lesson"), new RegExp(`^${group.name}`));
  await dialog.getByLabel("Что не так").fill(TEXT);
  await expect(dialog).toContainText(`${Array.from(TEXT).length} из 500`);
  await dialog.getByRole("button", { name: "Отправить" }).click();
  await expect(teacherPage.getByTestId("my-remark-dialog")).toHaveCount(0);
  await openFirstGroup(teacherPage);
  await expect(teacherPage.getByTestId("my-remark-trace")).toHaveText("замечание отправлено");
  await expect(teacherPage.getByTestId("my-remarks").getByRole("heading")).toHaveText("Замечания · 1");
  await expect(teacherPage.getByTestId("my-remark-state")).toHaveText(/^Замечание отправлено \d{2}\.\d{2}$/);
  await expectNoHorizontalScroll(teacherPage);

  // --- the owner: the quiet counter, the window, the reply
  const ownerPage = await signIn(org.owner);
  await ownerPage.goto(`/owner/payroll?month=${month}`);
  const counter = ownerPage.getByRole("button", { name: new RegExp(`^Замечания преподавателя .*${teacher.lastName ?? "Замечаев"}.*: 1$`) });
  await expect(counter).toHaveText("1 замечание ›");
  await counter.click();
  const window = ownerPage.getByRole("dialog");
  await expect(window.getByRole("heading", { name: "Замечания преподавателя" })).toBeVisible();
  const card = window.getByTestId("owner-remark");
  await expect(card).toHaveCount(1);
  await expect(card).toContainText(group.name);
  await expect(card.getByTestId("owner-remark-meta")).toContainText("Сейчас в зарплате:");
  await expect(card.getByTestId("owner-remark-text")).toHaveText(TEXT);
  await expect(card.getByTestId("owner-remark-journal")).toHaveAttribute("href", new RegExp(`/owner/groups/${group.id}\\?tab=attendance`));
  await expect(card.getByTestId("owner-remark-reply")).toHaveCount(0);   // the reply field waits for «Добавить ответ»
  await expect(card.getByTestId("owner-remark-resolve")).toHaveAttribute("data-variant", "secondary");
  await card.getByTestId("owner-remark-add-reply").click();
  await expect(card.getByTestId("owner-remark-resolve")).toHaveAttribute("data-variant", "primary");
  await card.getByLabel("Ответ преподавателю").fill(REPLY);
  await card.getByTestId("owner-remark-resolve").click();
  await expect(window.getByTestId("owner-remarks-none")).toHaveText("Открытых замечаний нет");
  await expect(window.getByTestId("owner-remarks-closed").locator("summary")).toHaveText(/^Разобранные · 1/);
  await expect(ownerPage.getByTestId("teacher-remarks")).toHaveCount(0);   // the counter is gone with no reload of the page
  await expectNoHorizontalScroll(ownerPage);

  // --- the teacher reads the answer
  await teacherPage.reload();
  await openFirstGroup(teacherPage);
  await expect(teacherPage.getByTestId("my-remark-trace")).toHaveText("замечание разобрано");
  await expect(teacherPage.getByTestId("my-remark-state")).toHaveText(/^Разобрано \d{2}\.\d{2}$/);
  await expect(teacherPage.getByTestId("my-remark-reply")).toHaveText(REPLY);
  await expectNoHorizontalScroll(teacherPage);
}

let org: Org;
test.beforeAll(async () => {
  org = await Org.create("Замечания о зарплате");
  await org.setPayrollBasis("held");
});

test("teacher reports an inaccuracy -> the owner sees the counter, answers and closes it -> the teacher reads the answer", async ({ signIn }) => {
  await wholeWay(org, signIn, false);
});

test("the same way on a phone: nothing scrolls sideways, the window fits @mobile", async ({ signIn }) => {
  await wholeWay(org, signIn, true);
});
