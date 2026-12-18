// READY-1 ALGO-80 80.2 (the last touch of the import screen): the file is checked and there is nothing to ADD (no student to add, no new group, no new teacher, no row that waits) - the main button is «Закрыть»
// (the same WRITE_CLOSE), not an active «Подтвердить импорт» that would write nothing; «Назад» stays; «Закрыть» asks nothing.  One test per line of «Крайние».
// The REAL ImportModal in a real DOM; the server is played from the samples of the server (the stand never words anything itself, LESSONS 262).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");

const ctx = setup(test);
const BUSY = '[aria-busy="true"]';
const COMMIT = "Подтвердить импорт";
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const commit = (page) => page.getByRole("button", { name: COMMIT, exact: true });
const close = (page) => page.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" });
async function open(answer, { width = 1280 } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer, { width, height: width === 375 ? 5200 : 3600 });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
/** The repeat of a file (the sample s1: 0 to add, 0 skipped) with the counters changed the way a case needs. */
const repeat = (counts = {}, extra = {}) => { const s = Q.load("preview_s1_repeat"); s.counts = { ...s.counts, ...counts }; return Object.assign(s, extra); };
const onlyClose = async (page, why) => {
  assert.equal(await commit(page).count(), 0, `${why}: no «Подтвердить импорт»`);
  assert.equal(await close(page).count(), 1, `${why}: the main button is «Закрыть»`);
  assert.equal(await close(page).isDisabled(), false, `${why}: it works`);
  assert.equal(await page.getByRole("button", { name: "Назад", exact: true }).count(), 1, `${why}: «Назад» stays`);
  assert.equal(await page.locator('[data-testid="import-commit-reason"]').count(), 0, `${why}: no new words`);
};

for (const width of [1280, 375]) {
  test(`(${width}) 80.2 a repeated file (0 to add, in the groups already, 0 skipped): «Закрыть», no «Подтвердить импорт»; no question on closing; the name has no «файл записан»`, async () => {
    const { page } = await open(Q.server(repeat()), { width });
    await onlyClose(page, "repeat");
    assert.equal(await page.getByRole("button", { name: "Закрыть — файл записан" }).count(), 0, "that name is only for the branch after a write");
    await close(page).click();
    assert.equal(await page.evaluate(() => window.__closed === true), true, "closes at once");
    assert.equal(await page.getByText("Закрыть без записи?").count(), 0, "nothing to lose: no question");
  });

  test(`(${width}) 80.2 EDGE all rows skipped (0 / 0 / N): «Закрыть», the list of reasons and «Скачать отчёт» stay`, async () => {
    const skipped = [2, 3, 4].map((row) => ({ code: "NO_GROUP", kind: "skip", message: "Нет группы", reason: "нет группы", row, sheet: "Ученики", student: `Ученик ${row}`, group: "7-Б" }));
    const { page } = await open(Q.server(repeat({ students_skipped: 3, students_total: 3, students_unchanged: 0, students_existing: 0 }, { skipped })), { width });
    await onlyClose(page, "all skipped");
    assert.equal(await page.locator('[data-testid="import-reasons"]').count(), 1, "the list of reasons");
    assert.equal(await page.getByRole("button", { name: "Скачать отчёт" }).count(), 1, "the report");
  });

  test(`(${width}) 80.2 EDGE a new group without students: «Подтвердить импорт» stays`, async () => {
    const { page } = await open(Q.server(repeat({ groups_new: 1 })), { width });
    assert.equal(await commit(page).count(), 1);
    assert.equal(await commit(page).isDisabled(), false);
    assert.equal(await close(page).count(), 0);
  });

  test(`(${width}) 80.2 EDGE a new teacher: «Подтвердить импорт» stays`, async () => {
    const { page } = await open(Q.server(repeat({ teachers_new: 1 })), { width });
    assert.equal(await commit(page).count(), 1);
    assert.equal(await commit(page).isDisabled(), false);
    assert.equal(await close(page).count(), 0);
  });

  test(`(${width}) 80.2 EDGE a student to add: «Подтвердить импорт» stays`, async () => {
    const { page } = await open(Q.server(repeat({ students_enrolled: 1 })), { width });
    assert.equal(await commit(page).isDisabled(), false);
    assert.equal(await close(page).count(), 0);
  });
}

/**
 * A list of two questions (rows 4 and 5 of the sample s2: a second group - «Добавить» / «Не добавлять», the server's own counters of the stand `reflect`): while a row waits the button is the disabled «Подтвердить импорт»;
 * every answer «Не добавлять» -> counted 0 to add, 2 skipped -> «Закрыть»; one answer «Добавить» -> counted 1 to add -> «Подтвердить импорт».
 */
function twoRows() {
  const base = Q.load("preview_s2_matches");
  base.review = base.review.filter((r) => [4, 5].includes(r.row));
  base.counts = { ...base.counts, students_enrolled: 0, students_new: 0, students_pending: 2, students_skipped: 0 };
  base.skipped = [];
  return base;
}
const pick = (page, what, row) => page.getByRole("radio", { name: `${what} — ${row.full_name}`, exact: true });
/** A server whose preview waits for `gate.wait` (when set) - the time of the count the test looks at. */
const gated = (base) => {
  const server = Q.server(base);
  const gate = { wait: null };
  return { gate, answer: async (request) => { if (gate.wait && request.path === "/auth/org/import/preview") await gate.wait; return server(request); } };
};

for (const width of [1280, 375]) {
  test(`(${width}) 80.2 EDGE «Не добавлять» to every question -> «Закрыть»; the answer back to «Добавить» -> «Подтвердить импорт»; while the server counts the button is the one that was, off (no flash)`, async () => {
    const base = twoRows();
    const { gate, answer } = gated(base);
    const { page } = await open(answer, { width });
    assert.equal(await commit(page).isDisabled(), true, "questions wait: the disabled «Подтвердить импорт»");
    assert.equal(await close(page).count(), 0);
    for (const row of base.review) { await pick(page, "Не добавлять", row).click(); await settle(page); }
    assert.equal(await page.locator('[data-testid="import-left"]').count(), 0, "all answered");
    await onlyClose(page, "every answer is «Не добавлять»");
    // back: «Добавить» on one row - while the server counts, «Закрыть» stays, off; then «Подтвердить импорт»
    let release; gate.wait = new Promise((resolve) => { release = resolve; });
    await page.getByRole("button", { name: /^Изменить/ }).first().click();   // the list folded to «Совпадения проверены · Изменить»
    await pick(page, "Добавить", base.review[0]).click();
    await page.waitForSelector('[data-testid="import-counting"]');
    assert.equal(await close(page).count(), 1, "while counting: the button that was");
    assert.equal(await close(page).isDisabled(), true, "and it is off");
    assert.equal(await commit(page).count(), 0, "no flash of the other button");
    release(); await settle(page);
    assert.equal(await close(page).count(), 0);
    assert.equal(await commit(page).isDisabled(), false, "something to add: «Подтвердить импорт» works");
  });
}

test("80.2 EDGE while the server counts the answer that makes «Закрыть» the way, the button stays «Подтвердить импорт», off (no flash of the other one)", async () => {
  const base = twoRows();
  const { gate, answer } = gated(base);
  const { page } = await open(answer);
  await pick(page, "Не добавлять", base.review[0]).click(); await settle(page);
  let release; gate.wait = new Promise((resolve) => { release = resolve; });
  await pick(page, "Не добавлять", base.review[1]).click();
  await page.waitForSelector('[data-testid="import-counting"]');
  assert.equal(await close(page).count(), 0, "no flash of «Закрыть»");
  assert.equal(await commit(page).isDisabled(), true, "the button that was, off");
  release(); await settle(page);
  await onlyClose(page, "counted");
});
