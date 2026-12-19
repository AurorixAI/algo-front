import { test, expect } from "../support/fixtures";
import { Org } from "../support/api";
import { writeFileSync } from "node:fs";
import { buildImportXlsx, writeImportFile } from "../support/import-file";
import { allStudents, chooseFile, counters, membersOf, namesOf, next, openImport, shot } from "../support/import-ui";
import { kids } from "../support/import-names";

/**
 * ALGO-78 §68.4 №1: a file of 30 rows WITHOUT phones, the centre has the same 30 children in ANOTHER group.
 *
 * Hand count BEFORE the run:
 *  - the centre: 30 cards (surnames all different), all in «Группа А»; «Группа Б» (the place of the file) is empty, 30 places (the default) - 30 rows fit exactly;
 *  - the file: 30 rows into «Группа Б», no phone, class 7 everywhere: every row has exactly ONE like student in the centre and the phones do not contradict (the file has none)
 *    -> rule 4: 30 questions «Похожий ученик уже есть в центре», «Нужен ответ» = 30, «Будет добавлено» = 0;
 *  - «Это они» (for all 30) -> 30 «Это он»; each of them already walks in «Группа А» -> the second choice of every row; «Добавить всех 30» -> «Нужен ответ» = 0, «Будет добавлено» = 30;
 *  - the write: NEW CARDS = 0 (30 students in the centre before and after), memberships of «Группа Б» = 30 exactly those 30 names, «Группа А» keeps its 30.
 */
test("1. file without phones, 30 like children in another group: «Это они» → «Добавить всех 30» → 0 new cards, 30 memberships @mobile", async ({ signIn }) => {
  const org = await Org.create("Имена-1");
  const teacher = await org.addStaff("teacher", "Именов");
  const other = await org.createGroup({ name: "Группа А", teacherId: teacher.userId });
  const target = await org.createGroup({ name: "Группа Б", teacherId: teacher.userId });
  const list = kids(30);
  for (const k of list) await org.addStudent(other, k.first, k.surname);
  expect((await allStudents(org)).length).toBe(30);
  expect((await membersOf(org, other.id)).length).toBe(30);
  expect((await membersOf(org, target.id)).length).toBe(0);

  const path = writeImportFile("names1.xlsx", list.map((k) => ({ surname: k.surname, name: k.first, group: "Группа Б" })));
  const page = await signIn(org.owner);
  const dialog = await openImport(page);
  await chooseFile(dialog, path);
  await next(dialog);

  // the questions: 30 of them, nothing is added yet
  expect(await counters(dialog)).toMatchObject({ "Нужен ответ": 30, "Будет добавлено": 0 });
  await expect(dialog.getByTestId("import-match")).toHaveCount(30);
  await shot(page, "import-1", "question");

  await dialog.getByRole("button", { name: "Это они" }).click();
  await expect(dialog.getByTestId("import-counting")).toHaveCount(0);
  await shot(page, "import-1", "they");
  await dialog.getByRole("button", { name: "Добавить всех 30" }).click();
  await expect(dialog.getByTestId("import-left")).toHaveCount(0);
  await expect.poll(async () => (await counters(dialog))["Будет добавлено"], { timeout: 30_000 }).toBe(30);
  expect(await counters(dialog)).toEqual({ "Будет добавлено": 30, "Уже в группах": 0, "Будет пропущено": 0 }); // «Нужен ответ» is shown only while something waits
  await shot(page, "import-1", "all-added");
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByTestId("import-outcome")).toBeVisible({ timeout: 60_000 });
  await expect(dialog.getByTestId("import-outcome")).toContainText("Готово: добавлено 30");
  await shot(page, "import-1", "done");

  // the data by the owner's roads: 0 new cards, 30 memberships in the target, the other group keeps its own
  expect((await allStudents(org)).length).toBe(30);
  expect(namesOf(await membersOf(org, target.id))).toEqual(list.map((k) => `${k.surname} ${k.first}`).sort());
  expect((await membersOf(org, other.id)).length).toBe(30);
});

const rowOf = (dialog: import("@playwright/test").Locator, name: string) => dialog.getByTestId("import-match").filter({ hasText: name });

/**
 * ALGO-78 §70.3 №10: the file is corrected ON THE DISK (§70.2.1).  Real files, chosen by path.
 *
 * Hand count BEFORE the run: the centre has 3 cards in «Группа А»: Каримов Азиз, Рахимов Санжар, Саидов Тимур; the target is «Группа Б» (empty, 30 places).
 *  - v1 (3 rows, no phones, class 7): all three are like a card -> «Нужен ответ» 3, «Будет добавлено» 0;
 *  - between the choice and «Далее» the file on the disk is replaced by v2 (rows: Каримов Азиз, Рахимов Санжар, Закиров Рустам): «Далее» works on the bytes READ at the choice -> still v1: 3 questions;
 *  - one answer is given (Саидов Тимур -> «Новый ученик»), «Назад», the SAME path is chosen again: the bytes are other (v2) -> the answers begin again: v2 = 2 questions + 1 new
 *    child -> «Нужен ответ» 2, «Будет добавлено» 1; the old answer of Саидов is gone (no such row any more);
 *  - answer in v2: Рахимов Санжар -> «Новый ученик»; «Назад»; the same path chosen again, the file NOT changed: the answer stays -> «Нужен ответ» 1 (only Каримов Азиз), «Будет добавлено» 2;
 *  - Каримов Азиз -> «Это он» + «Добавить» (he walks in «Группа А»), write: new cards = 2 (Рахимов Санжар the second, Закиров Рустам), «Группа Б» = 3 members:
 *    the card of Каримов Азиз + the two new ones; the cards of the centre 3 -> 5.
 */
test("10. the file corrected on the disk: «Далее» uses what was read at the choice; the same path again → new bytes reset the answers, the same bytes keep them", async ({ signIn }) => {
  const org = await Org.create("Имена-10");
  const teacher = await org.addStaff("teacher", "Исправов");
  const a = await org.createGroup({ name: "Группа А", teacherId: teacher.userId });
  const b = await org.createGroup({ name: "Группа Б", teacherId: teacher.userId });
  for (const [s, n] of [["Каримов", "Азиз"], ["Рахимов", "Санжар"], ["Саидов", "Тимур"]]) await org.addStudent(a, n, s);
  const v1 = [{ surname: "Каримов", name: "Азиз", group: "Группа Б" }, { surname: "Рахимов", name: "Санжар", group: "Группа Б" }, { surname: "Саидов", name: "Тимур", group: "Группа Б" }];
  const v2 = [{ surname: "Каримов", name: "Азиз", group: "Группа Б" }, { surname: "Рахимов", name: "Санжар", group: "Группа Б" }, { surname: "Закиров", name: "Рустам", group: "Группа Б" }];
  const path = writeImportFile("fixed.xlsx", v1);

  const page = await signIn(org.owner);
  const dialog = await openImport(page);
  await chooseFile(dialog, path);
  await expect(dialog.getByTestId("import-file-hint")).toHaveText("Исправили файл? Выберите его ещё раз");
  await shot(page, "import-10", "hint");
  writeFileSync(path, buildImportXlsx(v2)); // corrected on the disk AFTER the choice
  await next(dialog);
  expect(await counters(dialog)).toEqual({ "Будет добавлено": 0, "Уже в группах": 0, "Будет пропущено": 0, "Нужен ответ": 3 });
  await expect(rowOf(dialog, "Саидов Тимур")).toHaveCount(1);
  await expect(rowOf(dialog, "Закиров Рустам")).toHaveCount(0);
  await rowOf(dialog, "Саидов Тимур").getByRole("radio", { name: "Новый ученик" }).click();
  await expect.poll(async () => (await counters(dialog))["Нужен ответ"], { timeout: 20_000 }).toBe(2);

  // «Назад», the same path: the file is read again, the bytes are other -> the answers begin again
  await dialog.getByRole("button", { name: "Назад" }).click();
  await chooseFile(dialog, path);
  await next(dialog);
  await expect(rowOf(dialog, "Закиров Рустам")).toHaveCount(0); // a new child has no question
  await expect(rowOf(dialog, "Саидов Тимур")).toHaveCount(0);
  await expect.poll(async () => await counters(dialog), { timeout: 20_000 }).toEqual({ "Будет добавлено": 1, "Уже в группах": 0, "Будет пропущено": 0, "Нужен ответ": 2 });
  await shot(page, "import-10", "v2");
  await rowOf(dialog, "Рахимов Санжар").getByRole("radio", { name: "Новый ученик" }).click();
  await expect.poll(async () => (await counters(dialog))["Нужен ответ"], { timeout: 20_000 }).toBe(1);

  // the same path, the file NOT changed: the answers stay
  await dialog.getByRole("button", { name: "Назад" }).click();
  await chooseFile(dialog, path);
  await next(dialog);
  await expect.poll(async () => await counters(dialog), { timeout: 20_000 }).toEqual({ "Будет добавлено": 2, "Уже в группах": 0, "Будет пропущено": 0, "Нужен ответ": 1 });
  await shot(page, "import-10", "kept");

  const karim = rowOf(dialog, "Каримов Азиз");
  await karim.getByRole("radio", { name: "Это он" }).click();
  await expect(karim.getByTestId("import-second")).toBeVisible();
  await karim.getByRole("radio", { name: /^Добавить/ }).click();
  await expect.poll(async () => await counters(dialog), { timeout: 20_000 }).toEqual({ "Будет добавлено": 3, "Уже в группах": 0, "Будет пропущено": 0 });
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByTestId("import-outcome")).toContainText("Готово: добавлено 3", { timeout: 60_000 });
  await shot(page, "import-10", "done");

  expect((await allStudents(org)).length).toBe(5);
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Закиров Рустам", "Каримов Азиз", "Рахимов Санжар"].sort());
  // the second Рахимов Санжар is a NEW card (the answer «Новый ученик» of the kept answers), the first stays in «Группа А»
  expect((await allStudents(org)).filter((s) => s.full_name === "Рахимов Санжар").length).toBe(2);
  expect((await membersOf(org, a.id)).length).toBe(3);
});

/**
 * ALGO-78 §70.3 №11: a file WITH the sheet «Группы» (two NEW groups) and the answer of the write is cut AFTER the request reached the server.
 *
 * Hand count BEFORE the run: the centre is empty (no students, no groups); the file: sheet «Группы» = «Новая А», «Новая Б» (teacher = the centre's teacher), sheet «Ученики» = 6 children
 * (3 into each group, 6 different surnames, no phones), nobody is like anybody -> no questions: «Будет добавлено» 6.
 *  - the write goes through the server, the page gets a cut line (the answer is dropped by the test): the screen says «Связь прервалась…», looks at the file again: nothing is left ->
 *    «всё уже записано» and the footer's main button is «Закрыть»;
 *  - the data by the owner's roads: groups named «Новая А» / «Новая Б» = 1 each (not 2), students = 6 (once each), «Новая А» = 3 members, «Новая Б» = 3 members;
 *  - REPEAT: the same file again -> «Будет добавлено» 0, «Уже в группах» 6, no group is created again (groups with these names stay 1 each), students stay 6.
 */
test("11. file with the sheet «Группы» and a cut answer of the write → the screen checks itself → groups and students once each; the repeat adds nothing", async ({ signIn }) => {
  const org = await Org.create("Имена-11");
  const teacher = await org.addStaff("teacher", "Групповой");
  const list = kids(6);
  const rows = list.map((k, i) => ({ surname: k.surname, name: k.first, group: i < 3 ? "Новая А" : "Новая Б" }));
  const path = writeImportFile("groups11.xlsx", rows, [{ name: "Новая А", classLevel: 7, teacherEmail: teacher.email }, { name: "Новая Б", classLevel: 7, teacherEmail: teacher.email }]);
  expect((await org.owner.api.get<any[]>("/auth/org/groups")).length).toBe(0);

  const page = await signIn(org.owner);
  let reached = 0;
  await page.route("**/auth/org/import/commit", async (route) => {
    if (reached > 0) return route.continue();
    reached += 1;
    const response = await route.fetch(); // the request is at the server and the write is done...
    await response.body();
    await route.abort("connectionreset"); // ...and the answer never reaches the page
  });
  const dialog = await openImport(page);
  await chooseFile(dialog, path);
  await next(dialog);
  expect(await counters(dialog)).toEqual({ "Будет добавлено": 6, "Уже в группах": 0, "Будет пропущено": 0 });
  await shot(page, "import-11", "before-write");
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByText("Связь прервалась во время записи. Файл проверен заново — всё уже записано.")).toBeVisible({ timeout: 60_000 });
  await expect(dialog.getByRole("button", { name: "Закрыть — файл записан" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Подтвердить импорт" })).toHaveCount(0);
  await shot(page, "import-11", "cut-checked");
  expect(reached).toBe(1);

  const groups = await org.owner.api.get<any[]>("/auth/org/groups");
  expect(groups.map((g) => g.name).sort()).toEqual(["Новая А", "Новая Б"]);
  expect((await allStudents(org)).length).toBe(6);
  for (const [name, expected] of [["Новая А", list.slice(0, 3)], ["Новая Б", list.slice(3)]] as const) {
    const group = groups.find((g) => g.name === name);
    expect(namesOf(await membersOf(org, group.id))).toEqual(expected.map((k) => `${k.surname} ${k.first}`).sort());
  }

  // the repeat: the same file, nothing is added, nothing is created twice
  await dialog.getByRole("button", { name: "Закрыть — файл записан" }).click();
  const again = await openImport(page);
  await chooseFile(again, path);
  await next(again);
  await expect.poll(async () => await counters(again), { timeout: 20_000 }).toEqual({ "Будет добавлено": 0, "Уже в группах": 6, "Будет пропущено": 0 });
  // 80.2: nothing to add - the main button is «Закрыть», no «Подтвердить импорт»; «Закрыть» asks nothing
  await expect(again.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" })).toBeVisible();
  await expect(again.getByRole("button", { name: "Подтвердить импорт" })).toHaveCount(0);
  await shot(page, "import-11", "repeat");
  await again.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" }).click();
  await expect(again).toHaveCount(0);
  expect((await org.owner.api.get<any[]>("/auth/org/groups")).length).toBe(2);
  expect((await allStudents(org)).length).toBe(6);
});

/**
 * ALGO-78 §70.3 №12 + names theory §5: a list of 34 rows in LATIN, no phones, the classes written in the file; the centre's cards are RUSSIAN, 15 of them with a patronymic, the file has the same
 * children with «o'g'li».
 *
 * Hand count BEFORE the run.  The centre (group «Другая», class 7): 15 plain cards (Каримов Азиз …), 15 cards with a patronymic in the cell of the name («Азиз Рустамович» …) = 30,
 * plus three: «Ахмедов Тимур» (T), «Олимов Нурбек» (N), «Мирзаев Акбар» (M) = 33 cards.  The file (group «Группа 12», 40 places, class 7 in every row, no phones) has 34 rows:
 *   rows 2-16   the 15 plain children in Latin (Karimov Aziz …)                       - the same writing by the strict key: ONE like card each, not by guess;
 *   rows 17-31  the 15 children with the patronymic: «Aziz Rustam o'g'li» = «Азиз Рустамович»  - the same child written otherwise (§4.10);
 *   rows 32, 33 «Ahmedov Timur» twice                                                  - TWO rows for ONE card T (two namesakes);
 *   row 34      «Olimov Norbek»                                                        - Latin «o» may be «ў»: Norbek ~ Нурбек is a GUESS (§4 guesses, §7);
 *   row 35      «Mirzaev Akbar»                                                        - the person answers it BY HAND «Новый ученик» first.
 * A bulk «Это они» takes a row only when it is a direct like, no guess, the phones/classes do not contradict, and NO OTHER row of the file fits the same card (§5): so it takes the 30 children
 * (15 + 15, one button for each of the two situations) and does NOT take: the two Ahmedov rows (two rows - one card), Norbek (a guess), Mirzaev (the person's own answer is never overwritten).
 *  - after both buttons: «Будет добавлено» 0 until the second choice; «Добавить всех 30» (they walk in «Другая») -> 30 add; the 4 rows wait: «Нужен ответ» 3 (Mirzaev is answered by hand);
 *  - by hand: Ahmedov (first) «Это он» (+ «Добавить»), Ahmedov (second) «Новый ученик», Norbek «Новый ученик»; «Нужен ответ» 0, «Будет добавлено» 34 (30 + T + 3 new);
 *  - the write: cards 33 -> 36 (new: Ahmedov second, Norbek, Mirzaev), «Группа 12» = 34 members: the 30 + T + the three new; «Другая» keeps its 33.
 */
test("12. 34 rows in Latin, no phones, Russian cards with patronymics: the bulk buttons take 30 and leave 4 (two namesakes of one card, a guess, a manual answer) @mobile", async ({ signIn }) => {
  const org = await Org.create("Имена-12");
  const teacher = await org.addStaff("teacher", "Латинов");
  const other = await org.createGroup({ name: "Другая", teacherId: teacher.userId, maxStudents: 40 });
  const target = await org.createGroup({ name: "Группа 12", teacherId: teacher.userId, maxStudents: 40 });
  const list = kids(30);
  for (const [i, k] of list.entries()) await org.addStudent(other, i < 15 ? k.first : `${k.first} ${k.father}ович`, k.surname);
  for (const [s, n] of [["Ахмедов", "Тимур"], ["Олимов", "Нурбек"], ["Мирзаев", "Акбар"]]) await org.addStudent(other, n, s);
  expect((await allStudents(org)).length).toBe(33);

  const rows = [
    ...list.map((k, i) => ({ surname: k.surnameLat, name: i < 15 ? k.firstLat : `${k.firstLat} ${k.fatherLat} o'g'li`, classLevel: 7, group: "Группа 12" })),
    { surname: "Ahmedov", name: "Timur", classLevel: 7, group: "Группа 12" },
    { surname: "Ahmedov", name: "Timur", classLevel: 7, group: "Группа 12" },
    { surname: "Olimov", name: "Norbek", classLevel: 7, group: "Группа 12" },
    { surname: "Mirzaev", name: "Akbar", classLevel: 7, group: "Группа 12" },
  ];
  expect(rows.length).toBe(34);
  const path = writeImportFile("latin12.xlsx", rows);
  const page = await signIn(org.owner);
  const dialog = await openImport(page);
  await chooseFile(dialog, path);
  await next(dialog);
  const before = await allStudents(org);
  const idOf = (name: string) => before.find((c) => c.full_name === name)!.id;
  await expect(dialog.getByTestId("import-matches")).toBeVisible();
  expect(await counters(dialog)).toEqual({ "Будет добавлено": 0, "Уже в группах": 0, "Будет пропущено": 0, "Нужен ответ": 34 });
  const direct = dialog.getByTestId("import-group").filter({ hasText: "Похожий ученик уже есть в центре" });
  const spelled = dialog.getByTestId("import-group").filter({ hasText: "имя написано иначе" });
  // the labels of the buttons count the rows by the rule of §5 (the server's words): 16 of 18 = 15 + the not yet answered Mirzaev; Ahmedov twice (one card) is NOT taken
  await expect(direct).toContainText("Для 16 из 18:");
  await expect(spelled).toContainText("Для 15 из 16:"); // Norbek is a guess: not taken
  await shot(page, "import-12", "question");

  // the person's OWN answer first: Mirzaev -> «Новый ученик»; no bulk button overwrites it
  await rowOf(dialog, "строка 35").first().getByRole("radio", { name: "Новый ученик" }).click();
  await expect.poll(async () => (await counters(dialog))["Нужен ответ"], { timeout: 20_000 }).toBe(33);
  await expect(dialog.getByTestId("import-counting")).toHaveCount(0);
  await expect(direct).toContainText("Для 15 из");
  await direct.getByRole("button", { name: /^Это они/ }).click();
  await expect(dialog.getByTestId("import-counting")).toHaveCount(0);
  await spelled.getByRole("button", { name: /^Это они/ }).click();
  await expect(dialog.getByTestId("import-counting")).toHaveCount(0);
  await shot(page, "import-12", "they");
  // the 30 are «Это он», but each walks in «Другая»: the second choice is a button of each situation («Добавить всех 15» twice, 15 + 15 = 30); the question stays «Нужен ответ» 33 until then
  await direct.getByRole("button", { name: "Добавить всех 15" }).click();
  await expect(dialog.getByTestId("import-counting")).toHaveCount(0);
  await spelled.getByRole("button", { name: "Добавить всех 15" }).click();
  await expect(dialog.getByTestId("import-counting")).toHaveCount(0);
  await expect.poll(async () => (await counters(dialog))["Нужен ответ"], { timeout: 30_000 }).toBe(3); // Ahmedov x2 and Norbek
  // the four rows the buttons did not touch: still questions (3) or the person's own answer (1)
  for (const row of ["строка 32", "строка 33"]) await expect(rowOf(dialog, row).first().getByRole("radio", { name: "Новый ученик" })).not.toBeChecked();
  await expect(rowOf(dialog, "строка 34").first().getByRole("radio", { name: "Новый ученик" })).not.toBeChecked(); // Norbek (a guess) is still a question

  // by hand: Ahmedov (row 32) = T, Ahmedov (row 33) = a new child, Norbek = a new child
  const r32 = rowOf(dialog, "строка 32").first();
  await r32.getByRole("radio", { name: "Это он" }).click();
  await expect(r32.getByTestId("import-second")).toBeVisible();
  await r32.getByRole("radio", { name: /^Добавить/ }).click();
  await rowOf(dialog, "строка 33").first().getByRole("radio", { name: "Новый ученик" }).click();
  await rowOf(dialog, "строка 34").first().getByRole("radio", { name: "Новый ученик" }).click();
  await expect.poll(async () => await counters(dialog), { timeout: 30_000 }).toEqual({ "Будет добавлено": 34, "Уже в группах": 0, "Будет пропущено": 0 });
  await shot(page, "import-12", "all-answered");
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByTestId("import-outcome")).toContainText("Готово: добавлено 34", { timeout: 60_000 });
  await shot(page, "import-12", "done");

  // the data by the owner's roads
  const after = await allStudents(org);
  expect(after.length).toBe(36);
  for (const c of before) expect(after.find((a) => a.id === c.id)!.full_name).toBe(c.full_name); // no card renamed
  const members = await membersOf(org, target.id);
  expect(members.length).toBe(34);
  const oldIds = before.filter((c) => c.full_name !== "Олимов Нурбек" && c.full_name !== "Мирзаев Акбар").map((c) => c.id);
  expect(members.filter((m) => oldIds.includes(m.id)).length).toBe(31); // the 30 children and T
  expect(members.some((m) => m.id === idOf("Олимов Нурбек") || m.id === idOf("Мирзаев Акбар"))).toBe(false);
  expect(namesOf(members.filter((m) => !oldIds.includes(m.id)))).toEqual(["Ahmedov Timur", "Mirzaev Akbar", "Olimov Norbek"]);
  expect((await membersOf(org, other.id)).length).toBe(33);
});
