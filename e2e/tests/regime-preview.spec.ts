import { test, expect } from "../support/fixtures";
import { Org } from "../support/api";
import { businessNow } from "../support/time";

/**
 * REGIME-PREVIEW: a centre «Свой месяц у каждого ученика» -> «Общий месяц, 1-го числа».  The window «Изменить способ оплаты?» tells the OUTCOME (who, from which day, how much); its rows are the numbers of
 * the answer of the server (`regime_impact` of the dry run: the same call the window makes); «Изменить способ оплаты» saves; the journal of the settings shows the same summary with the same grid;
 * the way is returned the same day: the window asks «Вернуть прежний способ оплаты?» (the saving of today is cancelled, nobody starts anything).
 */
let org: Org;
test.beforeAll(async () => {
  org = await Org.create("Смена");
});

test("regime preview: the window shows the numbers of the server, the journal keeps the same summary, the return the same day is the frame «Вернуть прежний способ»", async ({ signIn }) => {
  const now = businessNow();
  const teacher = await org.addStaff("teacher", "Смена");
  const group = await org.createGroup({ name: "Группа Смена", teacherId: teacher.userId });
  await org.setGroupPrice(group.id, 700000);
  await org.addStudent(group, "Анвар", "Первый");
  await org.addStudent(group, "Бобур", "Второй");
  await org.setPaymentSettings({ accounting_start_date: now.date });
  await org.setPersonalPeriod();                                       // «Свой месяц у каждого ученика»

  // what the window will say: the dry run of the server with the body that «Сохранить» sends
  const preview = await org.owner.api.put("/auth/org/settings/payments?dry_run=true", { billing_anchor: "fixed_day", billing_day: 1 });
  const impact = preview.regime_impact;
  expect(impact.cancel_today).toBe(false);

  const page = await signIn(org.owner);
  await page.goto("/owner/settings?section=payments");
  const section = page.getByRole("region", { name: "Оплаты" });
  await section.getByRole("radio", { name: /Общий месяц для всех/ }).check();
  await section.getByRole("button", { name: "Сохранить" }).click();

  // --- the window: the head of the server, the rows are the numbers of the answer, the names are folded
  const dialog = page.getByRole("dialog", { name: "Изменить способ оплаты?" });
  await expect(dialog.getByTestId("regime-outcome")).toBeVisible();
  await expect(dialog.getByTestId("regime-summary")).toHaveText(impact.text.replace(/\s+/g, " "));
  const rowCount = impact.sections.reduce((n: number, s: any) => n + s.rows.length, 0);
  expect(await dialog.getByTestId("regime-row").count()).toBe(rowCount);
  for (const section_ of impact.sections) {
    for (const row of section_.rows) {
      const view = dialog.locator(`[data-testid="regime-row"][data-group="${row.group_id}"]`).first();
      const text = ((await view.textContent()) ?? "").replace(/[\s  ⁠]+/g, " ");
      const sum = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
      if (row.without) expect(text).toContain(`${sum(row.without.amount)} сум`);
      if (row.after_first) expect(text).toContain(`${sum(row.after_first.amount)} сум`);
      expect(text).toContain(row.group_name);
      await expect(view.getByText(row.student_names[0], { exact: true })).toBeHidden();      // the names stay folded
    }
  }
  await dialog.getByTestId("regime-confirm").click();
  await expect(page.getByTestId("regime-saved")).toHaveText("Способ оплаты изменён");

  // --- the journal: the same summary, the same grid
  const saved = await org.owner.api.get("/auth/org/settings/payments");
  expect(saved).toMatchObject({ billing_anchor: "fixed_day", billing_day: 1 });
  await page.getByRole("button", { name: /Журнал настроек оплат/ }).click();
  const entry = page.getByTestId("history-entry").first();
  await expect(entry.getByTestId("regime-outcome")).toBeVisible();
  await expect(entry).toContainText(impact.text.replace(/\s+/g, " ").slice(0, 40));
  expect(await entry.getByTestId("regime-row").count()).toBe(rowCount);

  // --- the same day the owner returns the old way: the window is the question of the return
  await section.getByRole("radio", { name: /Свой месяц у каждого ученика/ }).check();
  await section.getByRole("button", { name: "Сохранить" }).click();
  const back = page.getByRole("dialog", { name: "Вернуть прежний способ оплаты?" });
  await expect(back).toBeVisible();
  await expect(back.getByTestId("regime-confirm")).toHaveText("Вернуть прежний способ");
  await expect(back.getByRole("button", { name: "Оставить смену" })).toBeVisible();
});
