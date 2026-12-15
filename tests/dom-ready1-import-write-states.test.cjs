// READY-1 ALGO-80 S-Q (SPEC 55.1, 55.2, 55.7, 55.8): the states of a write of the import that got no clear answer, and what each pair of them says.  The REAL ImportModal in a real DOM; the server is the stand of
// `Q.writeStand` (phases idle -> running -> done: a preview during the write says `import_running: true`, a second write is refused with the 409 of the server, after the end the file is «уже в группе»); the words of the two
// 503 of the server are the ones of `src/core/overload.py` (see `Q.FUSE_BUSY`).  The table of the pairs («кто главнее») is in the answer of the pack; every pair that can happen has a test here.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");
const { plain: text } = require("./helpers/server-words.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const BUSY = '[aria-busy="true"]';
const COMMIT = "Подтвердить импорт";
const WRITE_BUSY = "Запись ещё идёт. Подождите и проверьте файл ещё раз";
const REASON = "Сначала проверьте файл ещё раз — нажмите «Проверить»";
// S-X3 (70.2.2): the file of `base()` has ONE skipped row (a refusal of the server), so after its write nothing is left to add but it is not «всё уже записано»: the words of the skipped rows.  The words «всё уже записано» (no row skipped) are tested in dom-ready1-import-sx3.test.cjs
const DONE_AFTER_WAIT = "Больше добавлять нечего. Не добавлено: 1 — причины ниже";
const OVERLOAD = "Сервер занят — ничего не записано. Повторите через несколько секунд.";
const LOST_CHECKED = "Связь прервалась во время записи. Файл проверен заново — ниже то, что ещё не записано.";
const PLAN_CHANGED = "Данные в центре изменились, пока окно было открыто. Проверьте ответы.";
const dialog = (page) => page.locator('[role="dialog"]');
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const commitButton = (page) => page.getByRole("button", { name: COMMIT });
const cardOf = (page, n) => page.locator(`[data-testid="import-match"][data-row="${n}"]`);
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } };
async function open(answer, { width = 1280 } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer, { width, height: width === 375 ? 5200 : 3600 });
  run.page.setDefaultTimeout(15000);
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const order = (calls) => calls.filter((c) => /import\/(commit|preview)$/.test(c.path)).map((c) => c.path.split("/").pop());
const previews = (calls) => calls.filter((c) => c.path === "/auth/org/import/preview");
const base = () => Q.load("preview_s5_answered");
const lost = (page) => page.locator('[data-testid="import-commit-lost"]');
const busyLine = (page) => page.locator('[data-testid="import-commit-busy"]');
const changed = (page) => page.locator('[data-testid="import-changed"]');
const NEW = /^Новый ученик/;
const counters = async (page) => (await page.locator('[data-testid="import-counters"] li').allInnerTexts()).map(text);
// S-R 56.2: the file of `base()` (the sample s5) before its write and the SAME file after it, counted by hand: 4 to add / 3 in the groups / 1 skipped -> 0 / 3 + 4 = 7 / 1
const BEFORE_WRITE = ["4 Будет добавлено", "3 Уже в группах", "1 Будет пропущено"];
const AFTER_WRITE = ["0 Будет добавлено", "7 Уже в группах", "1 Будет пропущено"];
const cut = (stand) => { if (stand.commits === 1) { stand.start(); return { abort: true }; } return null; };

/** The file of two «похожих» rows (the first two of the sample s2): both answered - the write is open. */
function twoRows() {
  const out = Q.load("preview_s2_matches");
  out.review = out.review.filter((r) => r.row <= 3);
  out.situations = out.situations.filter((one) => one.key === "similar").map((one) => ({ ...one, count: 2 }));
  out.counts = { ...out.counts, students_total: 2, students_pending: 2, students_unchanged: 0, students_existing: 2, students_new: 0, students_enrolled: 0 };
  return out;
}
/** The stand of the two rows: a list with answers has two students to add (the sample's counts of a list with no answer are zero) - after a cut line there is «ещё что записать». */
function twoRowsStand(options) {
  const stand = Q.writeStand(twoRows(), undefined, options);
  const plain = stand.answer;
  stand.answer = (request) => {
    const got = plain(request);
    if (request.path !== "/auth/org/import/preview" || stand.phase === "done" || !got?.json || Object.keys(Q.decisionsOf(request)?.answers ?? {}).length === 0) return got;
    return { json: { ...got.json, counts: { ...got.json.counts, students_enrolled: 2, students_pending: 0 } } };
  };
  return stand;
}
/** Two rows answered «Новый ученик», then the write is pressed: the stand answers by `commit`. */
async function answeredTwo(stand, width) {
  const run = await open(stand.answer, { width });
  await cardOf(run.page, 3).getByRole("radio", { name: NEW }).click(); await settle(run.page);
  await cardOf(run.page, 2).getByRole("radio", { name: NEW }).click(); await settle(run.page);
  return run;
}
/** The person opens the checked list and gives another answer to row 3. */
async function changeRow3(page) {
  await page.locator('[data-testid="import-matches-checked"]').getByRole("button", { name: /Изменить/ }).click();
  await page.locator('[data-testid="import-match-folded"][data-row="3"]').getByRole("button", { name: /Изменить/ }).click();
  await cardOf(page, 3).getByRole("radio", { name: /^Это он/ }).first().click();
}

for (const width of [1280, 375]) {
  test(`(${width}) 55.1 A: the write is cut while it is still on - «Запись ещё идёт…» with «Проверить», the write is closed with the reason; no «Файл проверен заново», no «данные изменились»; when the write ends, «Проверить» says «больше добавлять нечего» (1 не добавлено)`, async () => {
    const stand = Q.writeStand(base(), undefined, { commit: cut });
    const { page, calls } = await open(stand.answer, { width });
    assert.deepEqual(await counters(page), BEFORE_WRITE, "the file before its write");
    await commitButton(page).click();
    await busyLine(page).waitFor();
    await page.waitForFunction(() => !document.querySelector('[data-testid="import-commit-lost"]'));
    assert.ok(text(await busyLine(page).innerText()).startsWith(WRITE_BUSY), "«идёт запись» is the main line");
    assert.equal(await lost(page).count(), 0, "no «Связь прервалась…» line next to it");
    assert.equal(await changed(page).count(), 0, "the centre changed by the person's own write: no «данные изменились»");
    assert.equal(await commitButton(page).isDisabled(), true, "the write is closed");
    assert.equal(text(await page.locator('[data-testid="import-commit-reason"]').innerText()), REASON);
    assert.deepEqual(order(calls), ["preview", "commit", "preview"]);
    await shot(page, "commit-cut-while-running", width);
    stand.finish();
    await busyLine(page).getByRole("button", { name: "Проверить" }).click();
    await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.trim() === words, DONE_AFTER_WAIT);
    assert.deepEqual(await counters(page), AFTER_WRITE, "the SAME file after its write: nothing to add, the written ones are in the groups");
    assert.equal(await commitButton(page).count(), 0, "everything is written: no «Подтвердить импорт»");
    assert.equal(await page.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" }).count(), 1, "the way out is «Закрыть»");
    assert.equal(await changed(page).count(), 0);
    assert.equal(await page.locator('[data-testid="import-commit-reason"]').count(), 0);
    await shot(page, "commit-cut-then-all-written", width);
  });
}

test("55.1 A2: the rows of the recount after the cut line are NOT the plan of the person: «идёт запись» with a changed plan token - still no «данные изменились»", async () => {
  const stand = Q.writeStand(base(), undefined, { commit: cut });
  const moved = stand.answer;
  stand.answer = (request) => {
    const got = moved(request);
    return request.path === "/auth/org/import/preview" && stand.phase === "running" && stand.commits > 0 ? { json: { ...got.json, plan_token: "t".repeat(64) } } : got;
  };
  const { page } = await open(stand.answer);
  await commitButton(page).click();
  await busyLine(page).waitFor();
  await page.waitForTimeout(300);
  assert.equal(await changed(page).count(), 0, "the token moved by the write that is still on says nothing to the person");
  assert.equal(await lost(page).count(), 0);
});

for (const width of [1280, 375]) {
  test(`(${width}) 55.7 B: 409 «import in progress» -> the write ends -> «Проверить»: the same rule as after a cut line - «больше добавлять нечего» (1 не добавлено) (not «Будет добавлено 0» without words)`, async () => {
    const stand = Q.writeStand(base(), undefined, { commit: (st) => { st.start(); return { status: 409, json: { detail: Q.read("x_import_in_progress").body.detail } }; } });
    const { page } = await open(stand.answer, { width });
    assert.deepEqual(await counters(page), BEFORE_WRITE, "the file before its write");
    await commitButton(page).click();
    await busyLine(page).waitFor();
    stand.finish();
    await busyLine(page).getByRole("button", { name: "Проверить" }).click();
    await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.trim() === words, DONE_AFTER_WAIT);
    assert.deepEqual(await counters(page), AFTER_WRITE, "the SAME file after its write");
    assert.equal(await commitButton(page).count(), 0);
    assert.equal(await page.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" }).count(), 1);
    assert.equal(await changed(page).count(), 0);
    await shot(page, "commit-409-then-all-written", width);
  });
}

test("55.7 C: the window opened while a write of the centre was on (the preview says `import_running`): the write ends, «Проверить» says «больше добавлять нечего» (1 не добавлено)", async () => {
  const stand = Q.writeStand(base());
  stand.start();
  const { page } = await open(stand.answer);
  await busyLine(page).waitFor();
  stand.finish();
  await busyLine(page).getByRole("button", { name: "Проверить" }).click();
  await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.trim() === words, DONE_AFTER_WAIT);
  assert.equal(await commitButton(page).count(), 0);
});

test("55.7 D: the write ends but something is left (the file has more than the other write took): «Проверить» shows the list, no «всё уже записано»", async () => {
  const stand = Q.writeStand(base(), base(), { commit: (st) => { st.start(); return { status: 409, json: { detail: Q.read("x_import_in_progress").body.detail } }; } });
  const { page } = await open(stand.answer);
  await commitButton(page).click();
  await busyLine(page).waitFor();
  stand.finish();
  await busyLine(page).getByRole("button", { name: "Проверить" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="import-commit-busy"]'));
  assert.equal(await lost(page).count(), 0, "something is left to write: nothing says «всё уже записано»");
  assert.equal(await commitButton(page).isDisabled(), false, "the write is possible again");
});

test("55.7 E (the pair 409 x «идёт запись»): «Проверить» while the other write is still on - the screen's «Запись ещё идёт…» (the 409 words of the server go), the write stays closed with the reason", async () => {
  const stand = Q.writeStand(base(), undefined, { commit: (st) => { st.start(); return { status: 409, json: { detail: Q.read("x_import_in_progress").body.detail } }; } });
  const { page, calls } = await open(stand.answer);
  await commitButton(page).click();
  await busyLine(page).waitFor();
  assert.ok(text(await busyLine(page).innerText()).startsWith(Q.read("x_import_in_progress").body.detail.message), "the 409: the words of the server");
  await busyLine(page).getByRole("button", { name: "Проверить" }).click();
  await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-busy"]')?.textContent.startsWith(words), WRITE_BUSY);
  assert.equal(await commitButton(page).isDisabled(), true);
  assert.equal(text(await page.locator('[data-testid="import-commit-reason"]').innerText()), REASON);
  assert.equal(await lost(page).count(), 0);
  assert.deepEqual(order(calls), ["preview", "commit", "preview"]);
});

test("55.7 F: after a 409 the person changed an answer, then «Проверить» finds nothing to write - NOT «всё уже записано» (the answers are not the ones of the write)", async () => {
  const stand = Q.writeStand(twoRows(), undefined, { commit: (st) => { st.start(); return { status: 409, json: { detail: Q.read("x_import_in_progress").body.detail } }; } });
  const { page } = await answeredTwo(stand, 1280);
  await commitButton(page).click();
  await busyLine(page).waitFor();
  await changeRow3(page); await settle(page);
  stand.finish();
  await busyLine(page).getByRole("button", { name: "Проверить" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="import-commit-busy"]'));
  await settle(page);
  assert.equal(await lost(page).count(), 0, "the person gave another answer after the failure: no claim that everything is written");
});

test("55.7 G: a cut line, the file looked at again, the person changes an answer, the count finds nothing to write - NOT «всё уже записано»", async () => {
  const stand = twoRowsStand({ commit: (st) => { if (st.commits === 1) return { abort: true }; return null; } });
  const { page } = await answeredTwo(stand, 1280);
  await commitButton(page).click();
  await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.trim() === words, LOST_CHECKED);
  stand.finish();
  await changeRow3(page); await settle(page);
  const words = (await lost(page).count()) ? await lost(page).innerText() : "";
  assert.doesNotMatch(words, /всё уже записано/, "an answer given after the failure: the line does not claim everything is written");
});

for (const width of [1280, 375]) {
  test(`(${width}) 55.8 H: the fuse of the server refuses the write (503 «server_busy», nothing written): «Сервер занят — ничего не записано…», no check of the file, no «Запись могла пройти», the button works at once`, async () => {
    const stand = Q.writeStand(base(), undefined, { commit: (st) => (st.commits === 1 ? Q.FUSE_BUSY : null) });
    const { page, calls } = await open(stand.answer, { width });
    await commitButton(page).click();
    const line = page.locator('[data-testid="import-commit-overload"]');
    await line.waitFor();
    assert.equal(text(await line.innerText()), OVERLOAD);
    assert.equal(await line.getAttribute("data-variant"), "info");
    assert.deepEqual(order(calls), ["preview", "commit"], "nothing was written: the file is not looked at again");
    assert.equal(await lost(page).count(), 0, "no «Связь прервалась… Запись могла пройти»");
    assert.equal(await page.locator('[role="alert"]').count(), 0, "no red «Ошибка импорта»");
    assert.equal(await commitButton(page).isDisabled(), false, "the person may press again at once");
    assert.equal(await page.locator('[data-testid="import-commit-reason"]').count(), 0);
    await shot(page, "commit-overload", width);
    await commitButton(page).click();
    await page.waitForSelector('[data-testid="import-outcome"]');
    assert.equal(await line.count(), 0, "the second press went through: the line is gone with the window step");
  });
}

test("55.8 I: the POOL of the server answers a write with the same code «server_busy» but «Действие могло сохраниться» - that is NOT «nothing written»: the file is looked at again as after a cut line", async () => {
  const stand = Q.writeStand(base(), undefined, { commit: (st) => (st.commits === 1 ? Q.POOL_BUSY_WRITE : null) });
  const { page, calls } = await open(stand.answer);
  await commitButton(page).click();
  await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.trim() === words, LOST_CHECKED);
  assert.deepEqual(order(calls), ["preview", "commit", "preview"]);
  assert.equal(await page.locator('[data-testid="import-commit-overload"]').count(), 0);
});

test("55.8 J (the pair «обрыв-проверен» x 503): after a cut line and the check, the second press is refused by the fuse - the «Файл проверен заново» line gives way to «Сервер занят — ничего не записано»", async () => {
  const stand = Q.writeStand(base(), undefined, { commit: (st) => (st.commits === 1 ? { abort: true } : st.commits === 2 ? Q.FUSE_BUSY : null) });
  const { page } = await open(stand.answer);
  await commitButton(page).click();
  await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.trim() === words, LOST_CHECKED);
  await commitButton(page).click();
  await page.locator('[data-testid="import-commit-overload"]').waitFor();
  assert.equal(await lost(page).count(), 0, "one line over the list: the last answer of the server");
  assert.equal(await commitButton(page).isDisabled(), false);
});

test("55.1 K / 62.5 (the pair «данные изменились» x «идёт запись»): a count after an answer says «import_running» with another plan token - «Запись ещё идёт…», no «данные изменились»", async () => {
  const list = Q.secondList(4);
  const same = list.state({}).situations[0].actions[0];
  let running = false;
  const answer = Q.server(list.before, { after: (decisions) => (running ? Q.exact({ ...list.state(decisions.answers), plan_token: "k".repeat(64), import_running: true }) : null) });
  const { page } = await open(answer);
  running = true;
  await page.locator('[data-testid="import-group"][data-situation="similar"]').getByRole("button", { name: same.label }).click(); await settle(page);
  await busyLine(page).waitFor();
  assert.equal(await changed(page).count(), 0, "the plan moves while a write is on: nothing to tell the person yet");
  assert.equal(await commitButton(page).isDisabled(), true);
  // 62.5: while a write of the centre is on the list is READ-ONLY - the ready buttons and the cards are locked, the answers stay as they were
  assert.ok((await page.locator("fieldset:disabled").count()) >= 1, "the whole list is locked");
  assert.equal(await page.locator('[data-testid="import-match"] input[type="radio"]').first().isDisabled(), true, "the cards are locked");
});

test("55.1 L (the pair «обрыв-проверен» x «идёт запись»): after «ниже то, что ещё не записано» the next count says the write of the centre is on - «Запись ещё идёт…» takes the place of the line", async () => {
  const stand = twoRowsStand({ commit: (st) => { if (st.commits === 1) return { abort: true }; return null; } });
  const { page } = await answeredTwo(stand, 1280);
  await commitButton(page).click();
  await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.trim() === words, LOST_CHECKED);
  stand.start();
  await changeRow3(page); await settle(page);
  await busyLine(page).waitFor();
  assert.equal(await lost(page).count(), 0, "the running write is the main word");
  assert.equal(await commitButton(page).isDisabled(), true);
});

// ── 55.2: «строка ушла из списка» is silent ─────────────────────────────────────────────────────────────────────
const trimmed = (state, row) => { const out = Q.clone(state); out.review = out.review.filter((r) => r.row !== row); out.situations = out.situations.map((one) => ({ ...one, count: one.count - 1 })); return out; };
const appliedLine = (page) => page.locator('[data-testid="import-applied"]');
const groupOf = (page) => page.locator('[data-testid="import-group"][data-situation="similar"]');

for (const width of [1280, 375]) {
  test(`(${width}) 55.2 M / 56.1: the short row 14 of «Уже ходят в другие группы» (it repeats row 3) is answered «Добавить», then «Новые ученики» for the similar ones - the similar ones are new students, row 14 LEAVES the list: no «данные изменились», «Отменить» stays, every number of the section is the number of its rows`, async () => {
    const list = Q.inheritList();
    const { page, calls } = await open(Q.server(list.before, { after: (decisions) => (Object.keys(decisions.answers).length ? list.state(decisions.answers) : null) }), { width });
    const section = page.locator('[data-testid="import-group"][data-situation="second_group"]');
    assert.equal(await section.locator('[data-testid="import-short"]').count(), 5, "before: five rows in the section");
    assert.match(text(await section.locator("h5").innerText()), /· 5$/);
    assert.ok(await section.getByRole("button", { name: /^Добавить всех 5/ }).count() === 1 && (await section.innerText()).includes("Для всех 5:"), "before: the words say 5");
    await page.locator('[data-testid="import-short"][data-row="14"]').getByRole("radio", { name: /^Добавить/ }).click(); await settle(page);
    assert.equal(await page.locator('[data-testid="import-short"][data-row="14"]').count(), 1, "the row is still there while the similar ones are not new");
    await groupOf(page).getByRole("button", { name: /^Новые ученики/ }).click(); await settle(page);
    assert.equal(await page.locator('[data-testid="import-short"][data-row="14"]').count(), 0, "row 14 is out of the list");
    assert.equal(await section.locator('[data-testid="import-short"]').count(), 4, "four rows are left in the section");
    assert.match(text(await section.locator("h5").innerText()), /· 4$/);
    assert.equal(await section.getByRole("button", { name: /^Добавить всех 4/ }).count(), 1, "«Добавить всех» counts the rows that are left");
    assert.equal(await section.getByRole("button", { name: /^Добавить всех 5/ }).count(), 0);
    const captions = (await section.innerText()).match(/Для всех \d+:/g);
    assert.deepEqual(captions, ["Для всех 4:"], "the caption of the buttons says 4 (and says it once)");
    assert.equal(await changed(page).count(), 0, "a row that left the list by the person's own answer is no change of the centre");
    assert.equal(await appliedLine(page).count(), 1, "the line of the ready action is still there");
    assert.equal(text(await appliedLine(page).innerText()).startsWith("Добавим 4 новых учеников"), true, "its words are the server's, the rows of the similar section");
    assert.equal(await appliedLine(page).getByRole("button", { name: /^Отменить/ }).count(), 1, "«Отменить» stays");
    assert.equal(previews(calls).length, 3, "no extra count for it");
    await shot(page, "answer-removed-row-silently", width);
    await appliedLine(page).getByRole("button", { name: /^Отменить/ }).click(); await settle(page);
    assert.equal(await appliedLine(page).count(), 0, "«Отменить» works");
  });
}

test("55.2 N (62.5): a row that stays in the list changed its key in the centre - the SERVER names it in `dropped_rows`: the notice with its number, the answer of that row is dropped, «Отменить» goes (a real change of the centre)", async () => {
  const list = Q.secondList(4);
  const same = list.state({}).situations[0].actions[0];
  let moved = false;
  const neighbour = Q.clone(list.before);
  neighbour.review.find((r) => r.row === 3).row_key = "the-neighbour-wrote";
  const answer = Q.server(list.before, { current: () => (moved ? neighbour : list.before), after: (decisions) => {
    if (!moved) return null;
    const state = list.state(decisions.answers);
    state.review.find((r) => r.row === 3).row_key = "the-neighbour-wrote";
    return Q.exact(state);
  } });
  const { page } = await open(answer);
  moved = true;
  await groupOf(page).getByRole("button", { name: same.label }).click();
  await changed(page).waitFor();
  assert.equal(text(await changed(page).innerText()), `${PLAN_CHANGED.replace(" Проверьте ответы.", "")} Ответ в строке 3 снят — проверьте его.`);
  assert.equal(await appliedLine(page).count(), 0, "what was put by a ready action is forgotten");
});

test("55.2 O: the token of the plan changed with the same rows and keys - the notice, «Отменить» goes (the classification does not depend on the answers: it is the centre)", async () => {
  const list = Q.secondList(4);
  const same = list.state({}).situations[0].actions[0];
  let moved = false;
  const answer = Q.server(list.before, { after: (decisions) => (moved ? Q.exact({ ...list.state(decisions.answers), plan_token: "o".repeat(64) }) : null) });
  const { page } = await open(answer);
  moved = true;
  await groupOf(page).getByRole("button", { name: same.label }).click();
  await changed(page).waitFor();
  assert.equal(text(await changed(page).innerText()), PLAN_CHANGED);
  assert.equal(await appliedLine(page).count(), 0);
});

test("55.2 P: the row of the answer left the list AND the plan token moved at the same time - the notice stays (the token is a real reason)", async () => {
  const list = Q.secondList(4);
  const same = list.state({}).situations[0].actions[0];
  let moved = false;
  const answer = Q.server(list.before, { after: (decisions) => (moved ? Q.exact({ ...trimmed(list.state(decisions.answers), 5), plan_token: "p".repeat(64) }) : null) });
  const { page } = await open(answer);
  moved = true;
  await groupOf(page).getByRole("button", { name: same.label }).click();
  await changed(page).waitFor();
  assert.equal(await appliedLine(page).count(), 0);
});
