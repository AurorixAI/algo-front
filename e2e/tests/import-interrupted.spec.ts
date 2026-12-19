import { test, expect } from "../support/fixtures";
import { Org, runLesson, saveLessonMarks } from "../support/api";
import { buildImportXlsx, importCall, importCallPath, neighbourWrites, writeImportFile } from "../support/import-file";
import { allStudents, chooseFile, counters, importDialog, membersOf, namesOf, next, openImport, shot } from "../support/import-ui";
import { kids, manyKids } from "../support/import-names";

/**
 * ALGO-78 §68.4 №2-8: the import is interrupted, doubled, hurried by a neighbour - the real server, the real screen, a real .xlsx on the disk (chosen by path).
 * Every test has a centre of its own.  The cut line is made by Playwright (`route`): the request is sent to the server FIRST (`route.fetch()`), the answer is dropped after the write is done.
 */
const rowOf = (dialog: import("@playwright/test").Locator, text: string) => dialog.getByTestId("import-match").filter({ hasText: text });

/**
 * №2: the answer of the write is cut AFTER the request reached the server.
 * Hand count BEFORE the run: «Группа Б» (30 places) is empty; the file has 10 children, alike to nobody (10 different surnames), no phones, group «Группа Б» -> no questions, «Будет добавлено» 10.
 *  - the write is done at the server, the page gets a cut line: «Связь прервалась… всё уже записано», the main button of the footer is «Закрыть — файл записан», no «Подтвердить импорт»;
 *  - data by the owner's roads: 10 cards (no doubles), «Группа Б» = exactly those 10 names, once each.
 */
test("2. the answer of the write is cut after the request reached the server: the screen checks itself → «всё уже записано», «Закрыть»; no doubles", async ({ signIn }) => {
  const org = await Org.create("Обрыв-2");
  const teacher = await org.addStaff("teacher", "Обрывов");
  const target = await org.createGroup({ name: "Группа Б", teacherId: teacher.userId });
  const list = kids(10);
  const path = writeImportFile("cut2.xlsx", list.map((k) => ({ surname: k.surname, name: k.first, group: "Группа Б" })));

  const page = await signIn(org.owner);
  let sent = 0;
  await page.route("**/auth/org/import/commit", async (route) => {
    sent += 1;
    if (sent > 1) return route.continue();
    const response = await route.fetch();
    await response.body(); // the server has answered: the write is done
    await route.abort("connectionreset"); // the page never gets the answer
  });
  const dialog = await openImport(page);
  await chooseFile(dialog, path);
  await next(dialog);
  expect(await counters(dialog)).toEqual({ "Будет добавлено": 10, "Уже в группах": 0, "Будет пропущено": 0 });
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByText("Связь прервалась во время записи. Файл проверен заново — всё уже записано.")).toBeVisible({ timeout: 60_000 });
  await expect(dialog.getByRole("button", { name: "Закрыть — файл записан" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Подтвердить импорт" })).toHaveCount(0);
  await shot(page, "import-2", "all-written");
  expect(sent).toBe(1); // the screen did not send the write a second time
  expect((await allStudents(org)).length).toBe(10);
  expect(namesOf(await membersOf(org, target.id))).toEqual(list.map((k) => `${k.surname} ${k.first}`).sort());
  await dialog.getByRole("button", { name: "Закрыть — файл записан" }).click();
  await expect(importDialog(page)).toHaveCount(0);
});

/**
 * №3: a SLOW write and the cut on the limit of the line.
 * Hand count BEFORE the run: 5 groups «Много 1»…«Много 5» (100 places each), the centre has 3 cards in «Старая» (Каримов Азиз, Рахимов Санжар, Саидов Тимур); the file has 500 rows (the limit of a file since 19.12)
 * (5 groups x 100): 3 rows are alike to those cards (the person answers them «Новый ученик» by hand), 497 are alike to nobody -> «Нужен ответ» 0 after the answers, «Будет добавлено» 500.
 *  - the write of 500 rows takes about 10 s at the server (measured 8.4 s for 450); the answer is held by the test, the clock of the page goes 126 s ahead (the limit of the screen is 125 s,
 *    so it fires): the page gets a cut line while the server is still writing;
 *  - the screen looks at the file again: the server says «идёт запись» -> «Запись ещё идёт. Подождите и проверьте файл ещё раз», the button «Проверить», the list is for reading only
 *    (the radios of the 3 answered rows are disabled), the main button waits;
 *  - after the write ends «Проверить» -> «всё уже записано», «Закрыть»; data: cards 3 -> 503 (500 new, each once), every «Много N» has 100 members.
 */
test("3. a slow write and a cut on the limit of the line: «Запись ещё идёт… Проверить», the list is read-only → after the end «всё уже записано»", async ({ signIn }) => {
  test.setTimeout(240_000);
  const org = await Org.create("Обрыв-3");
  const teacher = await org.addStaff("teacher", "Медленнов");
  const old = await org.createGroup({ name: "Старая", teacherId: teacher.userId });
  for (const [s, n] of [["Каримов", "Азиз"], ["Рахимов", "Санжар"], ["Саидов", "Тимур"]]) await org.addStudent(old, n, s);
  const groups = [];
  for (let g = 1; g <= 5; g++) groups.push(await org.createGroup({ name: `Много ${g}`, teacherId: teacher.userId, maxStudents: 100 }));
  // the three like rows go first (rows 2-4); the other 497 are children of manyKids that are alike to nobody (the three names of the cards are left out)
  const likeNames = ["Каримов Азиз", "Рахимов Санжар", "Саидов Тимур"];
  const fresh = manyKids(1000).filter((k) => !likeNames.includes(`${k.surname} ${k.first}`)).slice(0, 497);
  const rows = [...likeNames.map((n) => ({ surname: n.split(" ")[0], name: n.split(" ")[1] })), ...fresh.map((k) => ({ surname: k.surname, name: k.first }))].map((r, i) => ({ ...r, group: `Много ${1 + (i % 5)}` }));
  expect(rows.length).toBe(500);
  expect(new Set(rows.map((r) => `${r.surname} ${r.name}`)).size).toBe(500);
  const path = writeImportFile("slow3.xlsx", rows);

  const page = await signIn(org.owner);
  let reached = 0;
  let writeDone: Promise<void> = Promise.resolve();
  await page.route("**/auth/org/import/commit", async (route) => {
    if (reached > 0) return route.continue();
    reached += 1;
    writeDone = (async () => {
      const response = await route.fetch(); // the server writes... (it takes ~10 s)
      await response.body();
    })();
    await writeDone.catch(() => undefined);
    await route.abort("connectionreset").catch(() => undefined);
  });
  const dialog = await openImport(page);
  await chooseFile(dialog, path);
  await next(dialog);
  await expect(dialog.getByTestId("import-matches")).toBeVisible();
  for (const who of ["Каримов Азиз", "Рахимов Санжар", "Саидов Тимур"]) {
    await rowOf(dialog, who).first().getByRole("radio", { name: "Новый ученик" }).click();
    await expect(dialog.getByTestId("import-counting")).toHaveCount(0);
  }
  await expect.poll(async () => await counters(dialog), { timeout: 30_000 }).toEqual({ "Будет добавлено": 500, "Уже в группах": 0, "Будет пропущено": 0 });
  await shot(page, "import-3", "before-write");
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByRole("button", { name: "Записываем…" })).toBeVisible();
  // the request has reached the server when the server itself says a write is on (the product's own preview road)
  await expect.poll(async () => (await importCallPath(org.owner, "preview", path)).body.import_running, { timeout: 30_000, intervals: [200] }).toBe(true);
  await page.clock.fastForward(126_000); // the limit of the screen (125 s) fires: a cut line
  await expect(dialog.getByText("Запись ещё идёт. Подождите и проверьте файл ещё раз")).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("button", { name: "Проверить" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Подтвердить импорт" })).toBeDisabled();
  await expect(dialog.getByTestId("import-commit-reason")).toHaveText("Сначала проверьте файл ещё раз — нажмите «Проверить»");
  await shot(page, "import-3", "still-writing");
  // the list is for reading only while a write is on: the whole block of the answers is one disabled fieldset (every answer inside is locked)
  await expect(dialog.locator("fieldset")).toHaveAttribute("disabled", "");

  await writeDone; // the write ends
  await expect.poll(async () => (await importCallPath(org.owner, "preview", path)).body.import_running, { timeout: 60_000, intervals: [500] }).toBe(false);
  await dialog.getByRole("button", { name: "Проверить" }).click();
  await expect(dialog.getByText("Запись закончилась. Файл проверен заново — всё уже записано.")).toBeVisible({ timeout: 30_000 });
  await expect(dialog.getByRole("button", { name: "Закрыть — файл записан" })).toBeVisible();
  await shot(page, "import-3", "all-written");

  expect((await allStudents(org)).length).toBe(503);
  for (const g of groups) expect((await membersOf(org, g.id)).length).toBe(100);
});

const A3 = [["Каримов", "Азиз"], ["Рахимов", "Санжар"], ["Саидов", "Тимур"]] as const;

async function centreWithThree(label: string) {
  const org = await Org.create(label);
  const teacher = await org.addStaff("teacher", "Двухвкладочный");
  const a = await org.createGroup({ name: "Группа А", teacherId: teacher.userId });
  const b = await org.createGroup({ name: "Группа Б", teacherId: teacher.userId });
  for (const [s, n] of A3) await org.addStudent(a, n, s);
  const path = writeImportFile("three.xlsx", A3.map(([s, n]) => ({ surname: s, name: n, group: "Группа Б" })));
  return { org, teacher, a, b, path };
}

/**
 * №4a: TWO TABS of one file.  The centre: «Группа А» holds Каримов Азиз, Рахимов Санжар, Саидов Тимур; the file (rows 2-4, no phones) sends the same three to «Группа Б» (empty).
 * Hand count BEFORE the run: every row has exactly one like card -> «Нужен ответ» 3 in each tab.
 *  - tab 2: row 2 «Новый ученик» (a would-be double of Каримов), rows 3, 4 «Это он» + «Не добавлять»;
 *  - tab 1: row 2 «Это он» + «Добавить», rows 3, 4 «Это он» + «Не добавлять» -> the write: «Группа Б» gets Каримов Азиз only, the cards stay 3;
 *  - tab 2 «Подтвердить импорт»: the card of Каримов Азиз is in «Группа Б» now -> the question of row 2 is another one (key changed), rows 3, 4 are the same questions:
 *    the server refuses (nothing is written), the screen takes off the answer of row 2 ONLY (and says «строка 2»), the answers of rows 3, 4 stay;
 *  - no double: the cards stay 3 (not 4), «Группа Б» = Каримов Азиз once; row 2 now stands «уже в группе» by default - nothing to answer.
 */
test("4a. two tabs of one file: the second tab answers «Новый ученик», the first writes → the second «Подтвердить» is refused, the answer is off, no double", async ({ signIn }) => {
  const { org, b, path } = await centreWithThree("Вкладки-4а");
  const tab1 = await signIn(org.owner);
  const tab2 = await signIn(org.owner);
  const d1 = await openImport(tab1);
  const d2 = await openImport(tab2);
  await chooseFile(d1, path); await next(d1);
  await chooseFile(d2, path); await next(d2);
  expect((await counters(d1))["Нужен ответ"]).toBe(3);
  expect((await counters(d2))["Нужен ответ"]).toBe(3);

  await rowOf(d2, "строка 2").getByRole("radio", { name: "Новый ученик" }).click();
  for (const r of ["строка 3", "строка 4"]) {
    await rowOf(d2, r).getByRole("radio", { name: "Это он" }).click();
    await rowOf(d2, r).getByRole("radio", { name: /^Не добавлять/ }).click();
  }
  await expect.poll(async () => (await counters(d2))["Нужен ответ"], { timeout: 20_000 }).toBeUndefined();

  await rowOf(d1, "строка 2").getByRole("radio", { name: "Это он" }).click();
  await rowOf(d1, "строка 2").getByRole("radio", { name: /^Добавить/ }).click();
  for (const r of ["строка 3", "строка 4"]) {
    await rowOf(d1, r).getByRole("radio", { name: "Это он" }).click();
    await rowOf(d1, r).getByRole("radio", { name: /^Не добавлять/ }).click();
  }
  await expect.poll(async () => (await counters(d1))["Нужен ответ"], { timeout: 20_000 }).toBeUndefined();
  await d1.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(d1.getByTestId("import-outcome")).toBeVisible({ timeout: 30_000 });
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Каримов Азиз"]);

  await shot(tab2, "import-4a", "before-confirm");
  await d2.getByRole("button", { name: "Подтвердить импорт" }).click();
  const notice = d2.getByTestId("import-changed");
  await expect(notice).toBeVisible({ timeout: 30_000 }); // 220: the line is over the list, no scrolling needed
  await expect(notice).toContainText("Данные в центре изменились");
  await shot(tab2, "import-4a", "refused");
  // the answer of row 2 is off: the row is «уже в группе» by default now (Каримов is in «Группа Б»), it is not a question; rows 3, 4 keep their answers; nothing was written by tab 2
  await expect(rowOf(d2, "строка 2")).toHaveCount(0);
  await expect(d2.getByText(/^Уже в этой группе: 1/)).toBeVisible();
  await expect(d2.getByTestId("import-match-folded").filter({ hasText: "строка 3" })).toContainText("это он, в «Группа Б» не добавляем");
  await expect(d2.getByTestId("import-match-folded").filter({ hasText: "строка 4" })).toContainText("это он, в «Группа Б» не добавляем");
  expect(await counters(d2)).toEqual({ "Будет добавлено": 0, "Уже в группах": 1, "Будет пропущено": 2 });
  expect((await allStudents(org)).length).toBe(3);
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Каримов Азиз"]);

  // 80.2: nothing is left to add (0 / 1 / 2) - the second tab has «Закрыть» and no «Подтвердить импорт»; it closes without a question, nothing new is written, still no double
  await expect(d2.getByRole("button", { name: "Подтвердить импорт" })).toHaveCount(0);
  await d2.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" }).click();
  await expect(d2).toHaveCount(0);
  expect((await allStudents(org)).length).toBe(3);
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Каримов Азиз"]);
});

/**
 * №4b: the same two tabs, but tab 2 uses the BULK button «Новые ученики» (all 3 rows -> new cards) and has the line «Отменить».
 * Hand count BEFORE the run: the same centre and file as 4a; tab 1 answers row 2 «Это он» + «Добавить», rows 3, 4 «Это он» + «Не добавлять» and writes (Каримов Азиз -> «Группа Б»).
 *  - tab 2 after the bulk: «Нужен ответ» 0, «Будет добавлено» 3 (three would-be doubles), the line «Для всех 3 … Отменить» is on the screen;
 *  - tab 2 «Подтвердить»: refused - the cards of the three are the same, but the card of Каримов is in «Группа Б» now: row 2's answer is taken off (it is «уже в группе» now), the answers of
 *    rows 3, 4 («Новый ученик») stay; the line with «Отменить» is GONE (it would bring back an answer of an old version of the row); the cards are still 3, «Группа Б» = Каримов Азиз once.
 */
test("4b. two tabs, the bulk «Новые ученики» in the second: the first writes → the second is refused, the line «Отменить» is gone, no double", async ({ signIn }) => {
  const { org, b, path } = await centreWithThree("Вкладки-4б");
  const tab1 = await signIn(org.owner);
  const tab2 = await signIn(org.owner);
  const d1 = await openImport(tab1);
  const d2 = await openImport(tab2);
  await chooseFile(d1, path); await next(d1);
  await chooseFile(d2, path); await next(d2);

  await d2.getByRole("button", { name: /^Новые ученики/ }).click();
  await expect(d2.getByTestId("import-counting")).toHaveCount(0);
  await expect.poll(async () => await counters(d2), { timeout: 20_000 }).toEqual({ "Будет добавлено": 3, "Уже в группах": 0, "Будет пропущено": 0 });
  await expect(d2.getByTestId("import-applied")).toContainText("Отменить");

  await rowOf(d1, "строка 2").getByRole("radio", { name: "Это он" }).click();
  await rowOf(d1, "строка 2").getByRole("radio", { name: /^Добавить/ }).click();
  for (const r of ["строка 3", "строка 4"]) {
    await rowOf(d1, r).getByRole("radio", { name: "Это он" }).click();
    await rowOf(d1, r).getByRole("radio", { name: /^Не добавлять/ }).click();
  }
  await expect.poll(async () => (await counters(d1))["Нужен ответ"], { timeout: 20_000 }).toBeUndefined();
  await d1.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(d1.getByTestId("import-outcome")).toBeVisible({ timeout: 30_000 });
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Каримов Азиз"]);

  await d2.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(d2.getByTestId("import-changed")).toContainText("Данные в центре изменились", { timeout: 30_000 });
  await expect(d2.getByTestId("import-applied")).toHaveCount(0); // «Отменить» of the bulk line is gone
  await shot(tab2, "import-4b", "refused");
  await expect(d2.getByText(/^Уже в этой группе: 1/)).toBeVisible();
  expect((await allStudents(org)).length).toBe(3); // no double of Каримов
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Каримов Азиз"]);
});

/**
 * №5: a NEIGHBOUR writes another file with the same child between the check and the write (through the product's roads, as another person of the centre).
 * Hand count BEFORE the run: «Группа А»: Каримов Азиз, Рахимов Санжар; «Группа Б», «Группа В» are empty.  The page's file: row 2 = Рахимов Санжар, row 3 = Каримов Азиз, both into «Группа Б»,
 * no phones -> 2 questions, both answered «Это он» + «Добавить» -> «Будет добавлено» 2.
 *  5a) the neighbour's file: Каримов Азиз into «Группа Б» (the same group) -> Каримов is in «Группа Б» now: row 3 is «уже в группе» by default (not a question); the write of the page is refused
 *      (`QUESTIONS_CHANGED`), NOTHING is written (Рахимов is not enrolled), the cards stay 2; after «Подтвердить» again: «Группа Б» = Каримов (the neighbour's) + Рахимов, once each, cards 2;
 *  5b) the neighbour's file: Каримов Азиз into «Группа В» (ANOTHER group) -> Каримов walks in «А» and «В» now: row 3 stays a question with another set of groups: the notice NAMES the row
 *      («строка 3») and the answer of row 3 is off (the question is asked again), row 2 keeps its answer; nothing written by the page; cards 2.
 */
async function pageWithTwoAnswers(label: string) {
  const org = await Org.create(label);
  const teacher = await org.addStaff("teacher", "Соседов");
  const a = await org.createGroup({ name: "Группа А", teacherId: teacher.userId });
  const b = await org.createGroup({ name: "Группа Б", teacherId: teacher.userId });
  const v = await org.createGroup({ name: "Группа В", teacherId: teacher.userId });
  await org.addStudent(a, "Азиз", "Каримов");
  await org.addStudent(a, "Санжар", "Рахимов");
  const path = writeImportFile("neighbour.xlsx", [{ surname: "Рахимов", name: "Санжар", group: "Группа Б" }, { surname: "Каримов", name: "Азиз", group: "Группа Б" }]);
  return { org, b, v, path };
}

test("5a. a neighbour writes the same child into the same group between the check and the write: refused, nothing written, no double", async ({ signIn }) => {
  const { org, b, path } = await pageWithTwoAnswers("Сосед-5а");
  const page = await signIn(org.owner);
  const dialog = await openImport(page);
  await chooseFile(dialog, path); await next(dialog);
  for (const r of ["строка 2", "строка 3"]) {
    await rowOf(dialog, r).getByRole("radio", { name: "Это он" }).click();
    await rowOf(dialog, r).getByRole("radio", { name: /^Добавить/ }).click();
  }
  await expect.poll(async () => await counters(dialog), { timeout: 20_000 }).toEqual({ "Будет добавлено": 2, "Уже в группах": 0, "Будет пропущено": 0 });

  const neighbour = writeImportFile("neighbour-b.xlsx", [{ surname: "Каримов", name: "Азиз", group: "Группа Б" }]);
  const { readFileSync } = await import("node:fs");
  const done = await neighbourWrites(org.owner, readFileSync(neighbour), "he", "add");
  expect(done.status).toBe(200);
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Каримов Азиз"]);

  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByTestId("import-changed")).toContainText("Данные в центре изменились", { timeout: 30_000 });
  await shot(page, "import-5a", "refused");
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Каримов Азиз"]); // Рахимов is NOT written: the refusal wrote nothing
  expect((await allStudents(org)).length).toBe(2);
  await expect(dialog.getByTestId("import-match-folded").filter({ hasText: "строка 2" })).toContainText("это он, добавим в «Группа Б»");
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByTestId("import-outcome")).toBeVisible({ timeout: 30_000 });
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Каримов Азиз", "Рахимов Санжар"]);
  expect((await allStudents(org)).length).toBe(2);
});

test("5b. a neighbour enrols the same child into ANOTHER group: the refusal names the row, its answer is off, row 2 keeps its own, nothing written", async ({ signIn }) => {
  const { org, b, v, path } = await pageWithTwoAnswers("Сосед-5б");
  const page = await signIn(org.owner);
  const dialog = await openImport(page);
  await chooseFile(dialog, path); await next(dialog);
  for (const r of ["строка 2", "строка 3"]) {
    await rowOf(dialog, r).getByRole("radio", { name: "Это он" }).click();
    await rowOf(dialog, r).getByRole("radio", { name: /^Добавить/ }).click();
  }
  await expect.poll(async () => await counters(dialog), { timeout: 20_000 }).toEqual({ "Будет добавлено": 2, "Уже в группах": 0, "Будет пропущено": 0 });

  const neighbour = writeImportFile("neighbour-v.xlsx", [{ surname: "Каримов", name: "Азиз", group: "Группа В" }]);
  const { readFileSync } = await import("node:fs");
  expect((await neighbourWrites(org.owner, readFileSync(neighbour), "he", "add")).status).toBe(200);
  expect(namesOf(await membersOf(org, v.id))).toEqual(["Каримов Азиз"]);

  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  const notice = dialog.getByTestId("import-changed");
  await expect(notice).toBeVisible({ timeout: 30_000 });
  await expect(notice).toContainText("Данные в центре изменились");
  await expect(notice).toContainText(/строк\S* 3/);
  await shot(page, "import-5b", "refused");
  // row 3 is asked again (no answer), row 2 keeps its answer
  await expect(rowOf(dialog, "строка 3").getByRole("radio", { name: "Это он" })).not.toBeChecked();
  await expect(dialog.getByTestId("import-match-folded").filter({ hasText: "строка 2" })).toBeVisible();
  expect(namesOf(await membersOf(org, b.id))).toEqual([]);
  expect((await allStudents(org)).length).toBe(2);
});

/**
 * №6: the phone of a student is edited in his CARD between the answer «Тот же, что строка N» and the write.
 * Hand count BEFORE the run: «Группа А» holds the card Рахимов Санжар with a phone Q of the centre; «Группа Б» and «Группа В» are empty.
 * The file: row 2 = Рахимов Санжар with ANOTHER phone P (not the card's: no confirmation, a question «Это он» / «Новый ученик»), into «Группа Б»;
 * row 3 = Рахимов Санжар without a phone into «Группа В» (a question: «Это он» / «Тот же, что строка 2» / «Новый ученик»).
 *  - the person answers row 2 «Новый ученик» (another phone = another child) and row 3 «Тот же, что строка 2» -> «Нужен ответ» 0;
 *  - the owner writes P into the phone of the card (the card's own «Телефон»): now row 2 has the SAME strict name and the SAME phone as the card - rule 1: it IS the card; the answer
 *    «Новый ученик» of row 2 would make a double of the card, and the answer of row 3 («тот же, что строка 2») follows it;
 *  - «Подтвердить импорт» is refused (nothing is written), the notice says the data changed, the answers of the rows 2 and 3 are off («Ответы в строках 2, 3 сняты»), row 2 is the card (only the second choice is asked), row 3 has no option «Тот же, что строка 2» any more: «Нужен ответ» 2;
 *  - nothing written: «Группа Б» and «Группа В» empty, the cards stay 1 (no double of Рахимов Санжар).
 */
test("6. the phone of the student is edited in the card after the answer «Тот же, что строка N»: the write is refused, the answer is off, nothing is written", async ({ signIn }) => {
  const org = await Org.create("Телефон-6");
  const teacher = await org.addStaff("teacher", "Телефонов");
  const a = await org.createGroup({ name: "Группа А", teacherId: teacher.userId });
  const b = await org.createGroup({ name: "Группа Б", teacherId: teacher.userId });
  const v = await org.createGroup({ name: "Группа В", teacherId: teacher.userId });
  const card = await org.addStudent(a, "Санжар", "Рахимов");
  const P = "+998901112233";
  const path = writeImportFile("phone6.xlsx", [
    { surname: "Рахимов", name: "Санжар", phone: P, group: "Группа Б" },
    { surname: "Рахимов", name: "Санжар", group: "Группа В" },
  ]);
  const page = await signIn(org.owner);
  const dialog = await openImport(page);
  await chooseFile(dialog, path); await next(dialog);
  expect((await counters(dialog))["Нужен ответ"]).toBe(2);
  await rowOf(dialog, "строка 2 ·").getByRole("radio", { name: "Новый ученик" }).click();
  await expect(dialog.getByTestId("import-counting")).toHaveCount(0);
  await rowOf(dialog, "строка 3 ·").getByRole("radio", { name: "Тот же, что строка 2" }).click();
  await expect(dialog.getByTestId("import-counting")).toHaveCount(0);
  await expect.poll(async () => (await counters(dialog))["Нужен ответ"], { timeout: 20_000 }).toBeUndefined();
  await shot(page, "import-6", "answered");

  await org.owner.api.put(`/auth/org/students/${card.id}`, { student_phone: P });
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  const notice = dialog.getByTestId("import-changed");
  await expect(notice).toBeVisible({ timeout: 30_000 });
  await expect(notice).toContainText("Данные в центре изменились");
  await expect(notice).toContainText("Ответы в строках 2, 3 сняты"); // both answers are off and the rows are named
  // row 2 is the card now (rule 1): it asks only the second choice; row 3 has no option «Тот же, что строка 2» any more - both are questions again
  await expect(rowOf(dialog, "строка 3 ·").getByRole("radio", { name: "Тот же, что строка 2" })).toHaveCount(0);
  await expect.poll(async () => (await counters(dialog))["Нужен ответ"], { timeout: 20_000 }).toBe(2);
  await shot(page, "import-6", "refused");
  expect((await allStudents(org)).length).toBe(1); // no double of the card
  expect((await membersOf(org, b.id)).length).toBe(0);
  expect((await membersOf(org, v.id)).length).toBe(0);
});

/**
 * №7: an OPTIONAL row of a closed group (a lesson is going on) → the lesson ends → the repeated load adds it.
 * Hand count BEFORE the run: «Группа А» holds the card Каримов Азиз; «Группа Б» holds Исмаилов Тимур and a lesson of «Группа Б» is IN PROGRESS (started, not finished); «Группа В» is empty and open.
 * The file (no phones): row 2 = Каримов Азиз -> «Б» (like the card of «А»); row 3 = Рахимов Санжар (new) -> «Б»; row 4 = Закиров Рустам (new) -> «В».
 *  - during the lesson: «Группа Б» does not take anybody: rows 2, 3 are skipped with the reason «идёт урок» and need NO answer (row 2 is an optional row: folded), row 4 is added:
 *    «Нужен ответ» 0, «Будет добавлено» 1, «Будет пропущено» 2; the write adds Закиров Рустам into «В» only: cards 2 -> 3, «Б» = Исмаилов only;
 *  - the lesson ends; the SAME file again: row 3 is added (new, «Б» is open), row 4 is «уже в группе», row 2 is a question again («Это он» + «Добавить», the person answers);
 *    «Нужен ответ» 1 -> 0 after the answers, «Будет добавлено» 2 (Каримов into «Б», Рахимов new), «Уже в группах» 1;
 *  - the write: «Группа Б» = Исмаилов Тимур, Каримов Азиз (the card of «А»), Рахимов Санжар (new); «Группа В» = Закиров Рустам once; cards 3 -> 4 (only Рахимов is new).
 */
test("7. an optional row of a closed group (a lesson is on) → the lesson ends → the repeated file adds it", async ({ signIn }) => {
  const org = await Org.create("Урок-7");
  const teacher = await org.addStaff("teacher", "Урокин");
  const a = await org.createGroup({ name: "Группа А", teacherId: teacher.userId });
  const b = await org.createGroup({ name: "Группа Б", teacherId: teacher.userId });
  const v = await org.createGroup({ name: "Группа В", teacherId: teacher.userId });
  await org.addStudent(a, "Азиз", "Каримов");
  const ismail = await org.addStudent(b, "Тимур", "Исмаилов");
  const lesson = await org.createLessonStartingNow(b.id);
  await runLesson(org.owner, lesson, { records: { [ismail.id]: "present" } }); // started, not finished: the group is at a lesson
  const path = writeImportFile("lesson7.xlsx", [
    { surname: "Каримов", name: "Азиз", group: "Группа Б" },
    { surname: "Рахимов", name: "Санжар", group: "Группа Б" },
    { surname: "Закиров", name: "Рустам", group: "Группа В" },
  ]);
  const page = await signIn(org.owner);
  const dialog = await openImport(page);
  await chooseFile(dialog, path); await next(dialog);
  expect(await counters(dialog)).toEqual({ "Будет добавлено": 1, "Уже в группах": 0, "Будет пропущено": 2 });
  const optional = dialog.getByTestId("import-match-folded").filter({ hasText: "строка 2" });
  await expect(optional).toContainText("не добавляем: идёт урок");
  await expect(dialog.getByText("Группа Б — идёт урок, загрузите файл после урока · 2 ученика")).toBeVisible();
  await expect(dialog.getByTestId("import-left")).toHaveCount(0); // nothing is required
  await shot(page, "import-7", "lesson-on");
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByTestId("import-outcome")).toContainText("Добавлено 1 из 3");
  await shot(page, "import-7", "written-during-lesson");
  expect((await allStudents(org)).length).toBe(3);
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Исмаилов Тимур"]);
  expect(namesOf(await membersOf(org, v.id))).toEqual(["Закиров Рустам"]);

  // the lesson ends; the same file once more
  await saveLessonMarks(org.owner, lesson, { status: "completed", records: { [ismail.id]: "present" } });
  await dialog.getByRole("button", { name: "Готово" }).click();
  const again = await openImport(page);
  await chooseFile(again, path); await next(again);
  expect(await counters(again)).toEqual({ "Будет добавлено": 1, "Уже в группах": 1, "Будет пропущено": 0, "Нужен ответ": 1 });
  await rowOf(again, "строка 2").getByRole("radio", { name: "Это он" }).click();
  await rowOf(again, "строка 2").getByRole("radio", { name: /^Добавить/ }).click();
  await expect.poll(async () => await counters(again), { timeout: 20_000 }).toEqual({ "Будет добавлено": 2, "Уже в группах": 1, "Будет пропущено": 0 });
  await shot(page, "import-7", "after-lesson");
  await again.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(again.getByTestId("import-outcome")).toContainText("Готово: добавлено 2");
  expect((await allStudents(org)).length).toBe(4);
  expect(namesOf(await membersOf(org, b.id))).toEqual(["Исмаилов Тимур", "Каримов Азиз", "Рахимов Санжар"]);
  expect(namesOf(await membersOf(org, v.id))).toEqual(["Закиров Рустам"]);
});

/**
 * №8: the name of a group with a NON-BREAKING HYPHEN (U+2011, as a report copied from a CSV gives it).
 * Hand count BEFORE the run: the centre has the group «Алгебра-9А» (an ordinary hyphen U+002D) and nothing else.  The file: the sheet «Группы» declares a NEW group «Геометрия‑7Б» (U+2011)
 * with the teacher of the centre; the sheet «Ученики» has 4 children (4 different surnames, no phones): 2 into «Алгебра‑9А» (U+2011), 2 into «Геометрия‑7Б» (U+2011).
 *  - the group «Алгебра-9А» is FOUND (not created again): groups in the centre after the write = 2, not 3;
 *  - the new group is created with the ORDINARY hyphen: its name is «Геометрия-7Б» (U+002D), there is no group whose name holds U+2011;
 *  - «Будет добавлено» 4; members: «Алгебра-9А» 2, «Геометрия-7Б» 2; cards 4.
 */
test("8. a group name with a non-breaking hyphen from a CSV report: the group is found, the new group is created with an ordinary hyphen", async ({ signIn }) => {
  const org = await Org.create("Дефис-8");
  const teacher = await org.addStaff("teacher", "Дефисов");
  const algebra = await org.createGroup({ name: "Алгебра-9А", teacherId: teacher.userId });
  const NB = "\u2011";
  const list = kids(4);
  const path = writeImportFile("hyphen8.xlsx", list.map((k, i) => ({ surname: k.surname, name: k.first, group: i < 2 ? `Алгебра${NB}9А` : `Геометрия${NB}7Б` })), [{ name: `Геометрия${NB}7Б`, classLevel: 7, teacherEmail: teacher.email }]);
  const page = await signIn(org.owner);
  const dialog = await openImport(page);
  await chooseFile(dialog, path); await next(dialog);
  expect(await counters(dialog)).toEqual({ "Будет добавлено": 4, "Уже в группах": 0, "Будет пропущено": 0 });
  await shot(page, "import-8", "preview");
  await dialog.getByRole("button", { name: "Подтвердить импорт" }).click();
  await expect(dialog.getByTestId("import-outcome")).toContainText("Готово: добавлено 4", { timeout: 30_000 });
  await shot(page, "import-8", "done");

  const groups = await org.owner.api.get<any[]>("/auth/org/groups");
  expect(groups.map((g) => g.name).sort()).toEqual(["Алгебра-9А", "Геометрия-7Б"]);
  expect(groups.some((g) => g.name.includes(NB))).toBe(false);
  expect(groups.find((g) => g.name === "Алгебра-9А").id).toBe(algebra.id);
  expect(namesOf(await membersOf(org, algebra.id))).toEqual(list.slice(0, 2).map((k) => `${k.surname} ${k.first}`).sort());
  expect(namesOf(await membersOf(org, groups.find((g) => g.name === "Геометрия-7Б").id))).toEqual(list.slice(2).map((k) => `${k.surname} ${k.first}`).sort());
  expect((await allStudents(org)).length).toBe(4);
});
