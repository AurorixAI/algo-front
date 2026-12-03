import { test, expect } from "../support/fixtures";
import { Org } from "../support/api";
import { addDays, businessNow, weekdayOf } from "../support/time";

/**
 * REGIME-PREVIEW: a centre «Свой месяц у каждого ученика» -> «Общий месяц, 1-го числа».  The students have a period that BEGAN BEFORE today (the date «Оплата с» is in the past), so the answer of the server
 * has rows - the test does not pass empty.  The window «Изменить способ оплаты?» tells the OUTCOME (who, from which day, how much): the head sentence and the numbers of the rows AND of the special rows are the answer
 * of the server (`regime_impact` of the dry run: the same call the window makes); «Изменить способ оплаты» saves; the journal of the settings shows the same summary with the same grid;
 * the way is returned the same day: the window asks «Вернуть прежний способ оплаты?», the saving of today is cancelled, and the settings read as they did before the first change.
 */
let org: Org;
test.beforeAll(async () => {
  org = await Org.create("Смена");
});

const sum = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const flat = (text: string | null) => (text ?? "").replace(/[\s  ⁠]+/g, " ");

test("regime preview: the window shows the numbers of the server (rows and special rows), the journal keeps the same summary, the return the same day is the frame «Вернуть прежний способ» and the settings are as before", async ({ signIn }) => {
  const today = businessNow().date;
  const teacher = await org.addStaff("teacher", "Смена");
  const group = await org.createGroup({ name: "Группа Смена", teacherId: teacher.userId });
  await org.setPersonalPeriod();                                                      // «Свой месяц у каждого ученика» BEFORE the first student
  await org.setPaymentSettings({ accounting_start_date: addDays(today, -60) });
  await org.setGroupPrice(group.id, 700000, { validFrom: addDays(today, -60) });
  // the period of every student began BEFORE today: «Оплата с» 10, 15 and 20 days ago (the new way starts from the end of each period)
  for (const [first, last, ago] of [["Анвар", "Первый", 10], ["Бобур", "Второй", 15], ["Валерий", "Третий", 20]] as const) {
    await org.addStudent(group, first, last, undefined, addDays(today, -ago));
  }
  const before = await org.owner.api.get("/auth/org/settings/payments");
  expect(before).toMatchObject({ period_mode: "calendar", billing_anchor: "payment_date" });

  // what the window will say: the dry run of the server with the body that «Сохранить» sends
  const preview = await org.owner.api.put("/auth/org/settings/payments?dry_run=true", { billing_anchor: "fixed_day", billing_day: 1 });
  const impact = preview.regime_impact;
  expect(impact.cancel_today).toBe(false);
  const rowCount = impact.sections.reduce((n: number, s: any) => n + s.rows.length, 0);
  expect(rowCount, "the students began their periods before today: the answer has rows (the test must not pass empty)").toBeGreaterThan(0);
  expect(impact.students_affected).toBeGreaterThan(0);

  const page = await signIn(org.owner);
  await page.goto("/owner/settings?section=payments");
  const section = page.getByRole("region", { name: "Оплаты" });
  await section.getByRole("radio", { name: /Общий месяц для всех/ }).check();
  await section.getByRole("button", { name: "Сохранить" }).click();

  // --- the window: the head of the server, the rows and the special rows are the numbers of the answer, the names are folded
  const dialog = page.getByRole("dialog", { name: "Изменить способ оплаты?" });
  await expect(dialog.getByTestId("regime-outcome")).toBeVisible();
  await expect(dialog.getByTestId("regime-summary")).toHaveText(impact.text.replace(/\s+/g, " "));
  expect(await dialog.getByTestId("regime-row").count()).toBe(rowCount);
  expect(await dialog.getByTestId("regime-section").count()).toBe(impact.sections.length);
  // every section of the answer has its own section of the window (by the day of the switch); a row is found INSIDE it by the group and its place among the rows of that group
  for (const section_ of impact.sections) {
    const part = dialog.locator(`[data-testid="regime-section"][data-switch="${section_.switch_on}"]`);
    expect(await part.count(), `one section of the window for the switch ${section_.switch_on}`).toBe(1);
    expect(await part.getByTestId("regime-row").count(), `rows of the section ${section_.switch_on}`).toBe(section_.rows.length);
    const seen: Record<string, number> = {};
    for (const row of section_.rows) {
      const nth = seen[row.group_id] ?? 0;
      seen[row.group_id] = nth + 1;
      const view = part.locator(`[data-testid="regime-row"][data-group="${row.group_id}"]`).nth(nth);
      const text = flat(await view.textContent());
      if (row.without) expect(text, `row ${row.group_name} of ${section_.switch_on}: without`).toContain(`${sum(row.without.amount)} сум`);
      if (row.after_first) expect(text, `row ${row.group_name} of ${section_.switch_on}: after`).toContain(`${sum(row.after_first.amount)} сум`);
      expect(text).toContain(row.group_name);
      await expect(view.getByText(row.student_names[0], { exact: true })).toBeHidden();      // the names stay folded
    }
  }
  // the special rows: as many as the server says (the list is short, so every one is drawn), each with the sums of the answer
  const specialRows = dialog.getByTestId("regime-special-row");
  if (impact.special_total > 0) {
    expect(await specialRows.count()).toBe(impact.special.length);
    await expect(dialog.getByTestId("regime-special-title")).toHaveText(new RegExp(`Не по общему правилу · ${impact.special_total - (impact.special_by_reason.package_running ?? 0)}`));
    for (const s of impact.special.filter((x: any) => x.reason !== "package_running")) {
      const line = flat(await dialog.locator(`[data-testid="regime-special-row"]`, { hasText: s.student_name }).first().textContent());
      if (s.after_first) expect(line).toContain(`${sum(s.after_first.amount)} сум`);
    }
  } else {
    expect(await specialRows.count()).toBe(0);
  }
  await dialog.getByTestId("regime-confirm").click();
  await expect(page.getByTestId("regime-saved")).toHaveText("Способ оплаты изменён");

  // --- the settings are changed; the journal: the same summary, the same grid, the same special count
  const saved = await org.owner.api.get("/auth/org/settings/payments");
  expect(saved).toMatchObject({ billing_anchor: "fixed_day", billing_day: 1 });
  await page.getByRole("button", { name: /Журнал настроек оплат/ }).click();
  const entry = page.getByTestId("history-entry").first();
  await expect(entry.getByTestId("regime-outcome")).toBeVisible();
  await expect(entry).toContainText(impact.text.replace(/\s+/g, " ").slice(0, 40));
  expect(await entry.getByTestId("regime-row").count()).toBe(rowCount);
  if (impact.special_total > 0) await expect(entry.getByTestId("regime-special-title")).toHaveText(new RegExp(`Не по общему правилу · ${impact.special_total}`));

  // --- the same day the owner returns the old way: the window is the question of the return, the saving cancels today's version
  await section.getByRole("radio", { name: /Свой месяц у каждого ученика/ }).check();
  await section.getByRole("button", { name: "Сохранить" }).click();
  const back = page.getByRole("dialog", { name: "Вернуть прежний способ оплаты?" });
  await expect(back).toBeVisible();
  await expect(back.getByTestId("regime-confirm")).toHaveText("Вернуть прежний способ");
  await expect(back.getByRole("button", { name: "Оставить смену" })).toBeVisible();
  // fix3: the window of the return lists the students whose charges the saving of today moved (rows «Сейчас / После отмены» of the server), or says «ни у кого ничего не изменится»
  const cancelPreview = await org.owner.api.put("/auth/org/settings/payments?dry_run=true", { period_mode: before.period_mode, billing_anchor: before.billing_anchor });
  const cancelImpact = cancelPreview.regime_impact;
  expect(cancelImpact.cancel_today).toBe(true);
  expect(cancelImpact.sections).toEqual([]);
  expect(cancelImpact.special).toEqual([]);
  // the periods of these students began BEFORE today, so the saving of today moved nobody's charge: the return says so and lists nobody (the case with rows is the test below)
  expect(cancelImpact.cancel_rows, "nobody's charge moved today").toEqual([]);
  await expect(back.getByTestId("regime-summary")).toContainText("ни у кого ничего не изменится");
  expect(await back.getByTestId("regime-cancel-row").count()).toBe(0);
  await back.getByTestId("regime-confirm").click();
  await expect(page.getByTestId("regime-saved")).toHaveText("Смена способа оплаты отменена");

  // the history of the way is as before the first change: the settings read the same, and the journal tells about the return
  const returned = await org.owner.api.get("/auth/org/settings/payments");
  expect(returned).toMatchObject({ period_mode: before.period_mode, billing_anchor: before.billing_anchor, billing_day: before.billing_day, lessons_per_payment: before.lessons_per_payment });
  const journal = await org.owner.api.get("/auth/org/settings/payments/history");
  expect(journal.items[0].details.kind).toBe("cancel");
  await expect(page.getByTestId("history-entry").first()).toContainText("Смена способа оплаты, сохранённая сегодня, отменена");
  // fix3: the journal keeps the rows of the return (here none: nobody's charge moved)
  expect(journal.items[0].details.cancel_rows).toEqual([]);
  expect(await page.getByTestId("history-entry").first().getByTestId("regime-cancel-row").count()).toBe(0);

  // fix3 (Б5): «Свой месяц» → «Общий месяц» → «Свой месяц» with a new term only: the saving sends the term alone, no `billing_anchor`
  await section.getByRole("radio", { name: /Общий месяц для всех/ }).check();
  await section.getByRole("radio", { name: /Свой месяц у каждого ученика/ }).check();
  await section.getByTestId("pay-due-days").fill("7");
  const sent: Record<string, unknown>[] = [];
  page.on("request", (request) => { if (request.method() === "PUT" && request.url().includes("/org/settings/payments")) sent.push(JSON.parse(request.postData() ?? "{}")); });
  await section.getByRole("button", { name: "Сохранить" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  for (const body of sent) {
    expect(Object.keys(body), "the way did not change: no field of the way goes to the server").not.toContain("billing_anchor");
    expect(Object.keys(body)).not.toContain("period_mode");
  }
});

/**
 * fix4 (п.3): a centre on PACKAGES -> «Общий месяц» with students whose package is PAID BUT NOT BEGUN (no lesson held): the switch is TODAY, so the return the same day has rows
 * («Сейчас» = the shared month begun today, «После отмены» = the package that waits for its first lesson) - the list is checked WITHOUT a condition and equals the answer of the server the window got.
 */
test("regime preview: packages -> the shared month, the package is paid but not begun - the return the same day lists the students (rows = the answer of the server), the way is as before", async ({ signIn }) => {
  test.setTimeout(240_000);
  const today = businessNow().date;
  const org = await Org.create("Смена пакет");
  const teacher = await org.addStaff("teacher", "Пакетов");
  const group = await org.createGroup({ name: "Группа Пакет", teacherId: teacher.userId });
  await org.setGroupPrice(group.id, 700000);
  // three weekly lessons on the weekdays of tomorrow, +3 and +5 days (never today): no lesson is held, so no package has begun
  const wrap = (weekday: number) => ((weekday - 1 + 7) % 7) + 1;
  for (const [i, ahead] of [1, 3, 5].entries()) {
    await org.owner.api.post("/auth/org/schedule/lessons", { groupId: group.id, dayOfWeek: wrap(weekdayOf(today) + ahead), startTime: "10:00", endTime: "11:00", topic: `Тема ${i + 1}` });
  }
  await org.setPaymentSettings({ accounting_start_date: today, period_mode: "lessons", lessons_per_payment: 12 });
  for (const [first, last] of [["Анвар", "Первый"], ["Бобур", "Второй"], ["Валерий", "Третий"]] as const) {
    const student = await org.addStudent(group, first, last);
    await org.pay(student.id, 700000);                                               // the package is paid, no lesson is held
  }
  const before = await org.owner.api.get("/auth/org/settings/payments");
  expect(before).toMatchObject({ period_mode: "lessons", lessons_per_payment: 12 });

  const page = await signIn(org.owner);
  const answers: any[] = [];                                                          // the answers of the dry runs the windows got
  page.on("response", async (response) => {
    if (response.request().method() === "PUT" && response.url().includes("/org/settings/payments") && response.url().includes("dry_run=true")) answers.push(await response.json().catch(() => null));
  });
  await page.goto("/owner/settings?section=payments");
  const section = page.getByRole("region", { name: "Оплаты" });
  await section.getByRole("radio", { name: /Общий месяц для всех/ }).check();
  await section.getByRole("button", { name: "Сохранить" }).click();
  const change = page.getByRole("dialog", { name: "Изменить способ оплаты?" });
  await expect(change.getByTestId("regime-outcome")).toBeVisible();
  await change.getByTestId("regime-confirm").click();
  await expect(page.getByTestId("regime-saved")).toHaveText("Способ оплаты изменён");
  expect(await org.owner.api.get("/auth/org/settings/payments")).toMatchObject({ period_mode: "calendar", billing_anchor: "fixed_day" });

  // the same day back to the package: the window of the return
  await section.getByRole("radio", { name: /Пакет уроков/ }).check();
  await section.getByRole("button", { name: "Сохранить" }).click();
  const back = page.getByRole("dialog", { name: "Вернуть прежний способ оплаты?" });
  await expect(back.getByTestId("regime-outcome")).toBeVisible();
  const cancelImpact = answers.map((a) => a?.regime_impact).filter(Boolean).pop();
  expect(cancelImpact.cancel_today).toBe(true);
  const rows = cancelImpact.cancel_rows as Array<{ students: number; student_names: string[]; now: { text: string; kind: string }; after_cancel: { text: string; kind: string; state: string | null } }>;
  expect(rows.length, "the packages are paid and not begun, the shared month begins today: the return has rows (no condition)").toBeGreaterThan(0);
  const listed = rows.reduce((n, r) => n + r.students, 0);
  expect(listed).toBe(3);
  await expect(back.getByTestId("regime-summary")).toContainText(`У ${listed} `);
  expect(await back.getByTestId("regime-cancel-row").count()).toBe(rows.length);
  const bare = (text: string | null) => (text ?? "").replace(/[\s\u00a0\u202f\u2060]+/g, "");
  for (const row_ of rows) {
    const view = back.getByTestId("regime-cancel-row").filter({ hasText: row_.student_names[0] }).first();
    // the package is the words of the server; a period is the sum, the dates and the part (its dates are in the row)
    const side = (s: { text: string; kind: string }) => (s.kind === "package" ? bare(s.text) : bare(s.text).slice(0, 11));
    const shown = bare(await view.textContent());
    expect(shown).toContain(side(row_.now));
    expect(shown).toContain(side(row_.after_cancel));
    await expect(view.getByText(row_.student_names[0], { exact: true })).toBeHidden();      // the names stay folded
  }
  expect(rows.some((r) => r.after_cancel.state === "not_begun"), "the package that waits for its first lesson is the side after the return").toBe(true);
  await back.getByTestId("regime-confirm").click();
  await expect(page.getByTestId("regime-saved")).toHaveText("Смена способа оплаты отменена");

  // the way is as before the first change; the journal keeps the same rows and says «До отмены»
  const returned = await org.owner.api.get("/auth/org/settings/payments");
  expect(returned).toMatchObject({ period_mode: before.period_mode, billing_anchor: before.billing_anchor, billing_day: before.billing_day, lessons_per_payment: before.lessons_per_payment });
  const journal = await org.owner.api.get("/auth/org/settings/payments/history");
  expect(journal.items[0].details.kind).toBe("cancel");
  expect(journal.items[0].details.cancel_rows.length).toBe(rows.length);
  await page.getByRole("button", { name: /Журнал настроек оплат/ }).click();
  const entry = page.getByTestId("history-entry").first();
  await expect(entry).toContainText("Смена способа оплаты, сохранённая сегодня, отменена");
  expect(await entry.getByTestId("regime-cancel-row").count()).toBe(rows.length);
  expect(await entry.textContent()).toContain("До отмены");
});
