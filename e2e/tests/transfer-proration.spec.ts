import { test, expect } from "../support/fixtures";
import { Org } from "../support/api";
import { addDays, businessNow } from "../support/time";

/**
 * TRANSFER-PRORATION (ALGO-37, Б3): a transfer in the middle of a personal month.  The student pays the whole period in the old group, the window of the transfer tells the sums of the server
 * (`transfer_explained` of the dry run: the same call the window makes), «Перевести» moves him; the statements of BOTH groups show the quiet line `sub` of the server under the cut charge and under the transfer
 * in, and the numbers of the rows are the numbers of the answer - the screen counts nothing.  The old group's transfer out has no quiet line of its own; its payment row says only the part laid on the charge (the rest went by the transfer: no advance line, no «остаток»).
 * Both groups meet 3 days a week (the share of the cut period is counted by lessons).
 */
let org: Org;
test.beforeAll(async () => {
  org = await Org.create("Перенос");
});

const flat = (text: string | null) => (text ?? "").replace(/[\s  ⁠]+/g, " ").trim();

test("transfer in the middle of a personal month: the statements of the old and of the new group say the server's lines and the server's numbers", async ({ signIn }) => {
  const today = businessNow().date;
  const teacher = await org.addStaff("teacher", "Перенос");
  const from = await org.createGroup({ name: "Группа Откуда", teacherId: teacher.userId });
  const to = await org.createGroup({ name: "Группа Куда", teacherId: teacher.userId });
  await org.setPersonalPeriod();
  await org.setPaymentSettings({ accounting_start_date: addDays(today, -60) });
  await org.setGroupPrice(from.id, 700000, { validFrom: addDays(today, -60) });
  await org.setGroupPrice(to.id, 700000, { validFrom: addDays(today, -60) });
  // 3 days a week in each group (Mon-Wed-Fri / Tue-Thu-Sat): the lessons of the period are counted by the server
  for (const [group, days] of [[from, [1, 3, 5]], [to, [2, 4, 6]]] as const) {
    for (const day of days) await org.owner.api.post("/auth/org/schedule/lessons", { groupId: group.id, dayOfWeek: day, startTime: "10:00", endTime: "11:00", topic: "Тема" });
  }
  // the period began 12 days ago: today is in the middle of it
  const student = await org.addStudent(from, "Анвар", "Переведённый", undefined, addDays(today, -12));
  await org.pay(student.id, 700000, {}, from.id);
  const oldMembership = await org.membershipId(student.id, from.id);

  // what the window will say: the dry run of the server with the body that «Перевести» sends
  const probe = await org.owner.api.post(`/auth/org/groups/${to.id}/students/${student.id}?dry_run=true`, { mode: "transfer", from_group_id: from.id });
  const explained = probe.transfer_explained?.[0];
  expect(explained, "the answer of the transfer carries the explanation of the sums (the test must not pass empty)").toBeTruthy();
  expect(explained.kept_amount + explained.carried_amount, "700 000 paid = what stays + what goes").toBe(700000);
  expect(explained.kept_amount).toBeLessThan(700000);

  const page = await signIn(org.owner);
  await page.goto(`/owner/students/${student.id}`);
  await page.getByTestId("enrol-transfer").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByTestId("assign-group-card").filter({ hasText: "Группа Куда" }).click();
  await expect(dialog.getByTestId("transfer-preview")).toBeVisible();
  // the window has no quiet line of the explanation of its own («оплачено 700 000 · за N уроков …»): the block «Что изменится» says it (the server no longer sends `transfer_explained.sub`)
  expect(flat(await dialog.innerText())).not.toMatch(/оплачено [\d\s]+ · за/);
  await dialog.getByTestId("assign-submit").click();
  await expect(dialog).toBeHidden();

  // the statements: the same lines and numbers as the server's
  const newMembership = await org.membershipId(student.id, to.id);
  const oldStatement = await org.owner.api.get(`/auth/org/memberships/${oldMembership}/statement`);
  const newStatement = await org.owner.api.get(`/auth/org/memberships/${newMembership}/statement`);
  const cut = oldStatement.rows.find((row: any) => row.type === "charge" && row.sub);
  const moved = newStatement.rows.find((row: any) => row.type === "transfer_in");
  expect(cut, "the cut charge of the old group has the explanation of the server").toBeTruthy();
  expect(moved?.sub, "the transfer into the new group has the explanation of the server").toBeTruthy();
  expect(moved.credit, "what came to the new group = what the window promised").toBe(explained.carried_amount);
  expect(cut.debit, "what stayed in the old group = what the window promised").toBe(explained.kept_amount);

  await page.goto(`/owner/payments/statement/${oldMembership}`);
  await page.getByRole("button", { name: "Все месяцы" }).click();
  await expect(page.getByTestId("statement-row-charge").filter({ hasText: flat(cut.sub) })).toHaveCount(1);
  await expect(page.getByTestId("statement-row-transfer_out")).toBeVisible();
  const outRow = page.getByTestId("statement-row-transfer_out");
  const outOutput = flat(await outRow.innerText());
  expect(outOutput, "the transfer out of the old group has no quiet line of its own").not.toContain(flat(moved.sub));
  // the server sends under the payment only what lies on a charge (the rest went by the transfer, no advance line): the screen says no «остаток» and no advance of its own
  await expect(page.getByTestId("statement-row-payment")).not.toContainText("остаток");
  await expect(page.getByTestId("statement-row-payment")).not.toContainText("аванс на следующие уроки");

  await page.goto(`/owner/payments/statement/${newMembership}`);
  await page.getByRole("button", { name: "Все месяцы" }).click();
  await expect(page.getByTestId("statement-row-transfer_in").filter({ hasText: flat(moved.sub) })).toHaveCount(1);
});
