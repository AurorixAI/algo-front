import { test, expect } from "../support/fixtures";
import { Org } from "../support/api";
import { writeImportFile } from "../support/import-file";
import { allStudents, chooseFile, counters, membersOf, namesOf, next, openImport, shot } from "../support/import-ui";

/**
 * ALGO-78 §68.1 / REL-1 №13: a student was REMOVED from the group TODAY, the money was handed back to him earlier (a refund), and he is in the file again → the check says at once that it will
 * skip him and why; the write says the same; the other rows are written.  The words are the server's (`LEAVE_UNDO_SINGLE_ONLY`: the single adding shows the window with the numbers).
 *
 * Hand count BEFORE the run: «Группа Г» (price 800 000, 30 places); Каримов Азиз is enrolled today, paid 1 600 000, got 100 000 back (a refund of the advance: accepted, the product's
 * limit «можно вернуть» is 1 265 000 on the day of the run), and was REMOVED from the group today (members 0, the card stays: 1 card).  The file: row 2 = Каримов Азиз with the phone of his card
 * (rule 1: it IS the card, no question; he has no live group) into «Группа Г»; rows 3-5 = three children alike to nobody into «Группа Г».
 *  - the check: «Будет добавлено» 3, «Будет пропущено» 1, «Нужен ответ» none; the list of reasons says «ученика убрали сегодня, и ему уже возвращали деньги: добавьте его отдельно» (1 ученик);
 *  - the write: «Добавлено 3 из 4», «Пропущено: 1», the same reason; the cards 1 -> 4; «Группа Г» = the three new ones (Каримов Азиз is NOT back in it);
 *  - the money of Каримов is untouched: his statement has the same number of rows before and after, the refund stays alive (not voided), the payments are the same.
 */
test("13. removed from the group today, money handed back earlier, in the file again: the check and the write both skip him with the reason, the others are written @mobile", async ({ signIn }) => {
  const org = await Org.create("Деньги-13");
  const teacher = await org.addStaff("teacher", "Возвратов");
  const group = await org.createGroup({ name: "Группа Г", teacherId: teacher.userId });
  await org.setGroupPrice(group.id, 800000);
  const x = await org.addStudent(group, "Азиз", "Каримов");
  const membership = await org.membershipId(x.id, group.id);
  await org.pay(x.id, 1600000, {}, group.id);
  const refund = await org.owner.api.post(`/auth/org/memberships/${membership}/refunds`, { amount: 100000, method: "cash", reason: "ученик не придёт" });
  expect(refund.refund.voided_at).toBeNull();
  await org.owner.api.del(`/auth/org/groups/${group.id}/students/${x.id}`);
  expect((await membersOf(org, group.id)).length).toBe(0);
  const card = (await allStudents(org)).find((s) => s.id === x.id);
  expect(card.groups_count).toBe(0);
  const statementBefore = await org.owner.api.get<any>(`/auth/org/memberships/${membership}/statement`);

  const fresh = [["Рахимов", "Санжар"], ["Саидов", "Тимур"], ["Турсунов", "Рустам"]].map(([surname, name]) => ({ surname, name, group: "Группа Г" }));
  const path = writeImportFile("money13.xlsx", [{ surname: "Каримов", name: "Азиз", phone: card.student_phone, group: "Группа Г" }, ...fresh]);

  const page = await signIn(org.owner);
  const dialog = await openImport(page);
  await chooseFile(dialog, path); await next(dialog);
  expect(await counters(dialog)).toEqual({ "Будет добавлено": 3, "Уже в группах": 0, "Будет пропущено": 1 });
  await expect(dialog.getByTestId("import-left")).toHaveCount(0);
  const reason = dialog.getByTestId("import-reason");
  await expect(reason).toHaveCount(1);
  await expect(reason).toContainText("ученика убрали сегодня, и ему уже возвращали деньги: добавьте его отдельно");
  await expect(reason).toContainText("1");
  await shot(page, "import-13", "check");

  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByTestId("import-outcome")).toContainText("Добавлено 3 из 4", { timeout: 30_000 });
  await expect(dialog.getByTestId("import-outcome")).toContainText("Пропущено: 1");
  await expect(dialog.getByText("ученика убрали сегодня, и ему уже возвращали деньги: добавьте его отдельно")).toBeVisible();
  await shot(page, "import-13", "done");

  expect((await allStudents(org)).length).toBe(4);
  expect(namesOf(await membersOf(org, group.id))).toEqual(fresh.map((r) => `${r.surname} ${r.name}`).sort());
  const statementAfter = await org.owner.api.get<any>(`/auth/org/memberships/${membership}/statement`);
  expect(statementAfter.rows.length).toBe(statementBefore.rows.length);
  expect(JSON.stringify(statementAfter.rows)).toBe(JSON.stringify(statementBefore.rows));
});
