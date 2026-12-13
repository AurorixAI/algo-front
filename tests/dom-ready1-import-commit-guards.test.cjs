// READY-1 ALGO-80 44.1-44.2 (checks of the code by Opus): the mass buttons wait while the server counts the answers (and never touch a row whose answer is not yet counted); a write without an answer / with 5xx / with 409
// says what happened and what to do, in the window, at once.  The REAL ImportModal in a real DOM; the server is played from the samples (secondList = s2 -> s7 -> s5 extended; s5 for the write).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const text = (s) => String(s ?? "").replace(/[\s ]+/g, " ").trim();
const BUSY = '[aria-busy="true"]';
const COMMIT = "Подтвердить импорт";
const WRITE_LOST = "Связь прервалась. Запись могла пройти — проверяем файл ещё раз";
const dialog = (page) => page.locator('[role="dialog"]');
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const group = (page) => page.locator('[data-testid="import-group"][data-situation="similar"]');
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } };
async function open(answer, { width = 1280 } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer, { width, height: width === 375 ? 5200 : 3600 });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const inView = (locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(); const box = el.closest('[role="dialog"]').querySelector("*").ownerDocument.defaultView; return r.top >= 0 && r.bottom <= box.innerHeight && r.height > 0; });

for (const width of [1280, 375]) {
  test(`(${width}) 44.1 three comparison rows -> «Это они» -> row 4 changed to «Новый ученик» BEFORE the count answers: the mass buttons are off with the reason, and the write carries no consent for row 4`, async () => {
    const list = Q.secondList(3);
    const server = Q.server(list.before, { after: list.after, commit: (decisions, request, state) => { written = decisions; return { json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } }; } });
    let written = null, gate = null;
    const answer = async (request) => { if (gate && request.path === "/auth/org/import/preview") await gate; return server(request); };
    const { page, calls } = await open(answer, { width });
    const [same] = list.state({}).situations[0].actions;
    await group(page).getByRole("button", { name: same.label }).click(); await settle(page);
    const addAll = group(page).getByRole("button", { name: "Добавить всех 3" });
    assert.equal(await addAll.isDisabled(), false, "counted: the button works");
    assert.equal(await page.locator('[data-testid="import-actions-reason"]').count(), 0);

    let release; gate = new Promise((resolve) => { release = resolve; });
    const row4 = list.rows[2].row;
    await page.locator(`[data-testid="import-match"][data-row="${row4}"]`).locator("label").filter({ hasText: /^\s*Новый ученик\s*$/ }).first().click();
    assert.equal(await addAll.isDisabled(), true, "while the server counts the new answer «Добавить всех 3» is off");
    for (const button of await group(page).locator('[data-testid="import-actions"] button').all()) assert.equal(await button.isDisabled(), true);
    assert.equal(text(await page.locator('[data-testid="import-actions-reason"]').innerText()), "Проверяем ваши ответы…");
    await shot(page, "bulk-disabled-while-counting", width);
    release(); await settle(page);
    assert.equal(await page.locator('[data-testid="import-actions-reason"]').count(), 0, "the count came: no reason");
    // row 4 stays «Новый» and carries no consent: the other two rows are answered by hand, then the write
    for (const row of list.rows.slice(0, 2)) await page.locator(`[data-testid="import-match"][data-row="${row.row}"]`).getByRole("radio", { name: /^Добавить/ }).click(), await settle(page);
    await page.getByRole("button", { name: COMMIT }).click();
    await page.waitForSelector('[data-testid="import-outcome"]');
    assert.deepEqual(written.answers[String(row4)], { who: "new", second_group: null }, "row 4: «Новый ученик», no consent for the second group");
    assert.equal(calls.filter((c) => c.path === "/auth/org/import/commit").length, 1);
  });
}

const base = () => Q.load("preview_s5_answered");
/** The write answers `first`, the next preview is the sample again (the file as the server sees it after the write). */
function writeThat(first) {
  const server = Q.server(base());
  return (request) => (request.path === "/auth/org/import/commit" ? first : server(request));
}
const order = (calls) => calls.filter((c) => /import\/(commit|preview)$/.test(c.path)).map((c) => c.path.split("/").pop());

for (const width of [1280, 375]) {
  test(`(${width}) 44.2 no answer to the write (a cut line): «Связь прервалась…» and the file is checked again at once`, async () => {
    const { page, calls } = await open(writeThat({ abort: true }), { width });
    await page.getByRole("button", { name: COMMIT }).click();
    const line = page.locator('[data-testid="import-commit-lost"]');
    await line.waitFor();
    assert.equal(text(await line.innerText()), WRITE_LOST);
    assert.ok(await inView(line), "the line is in the window without scrolling");
    assert.deepEqual(order(calls), ["preview", "commit", "preview"], "the preview of the same file follows the write at once");
    assert.equal(await page.locator('[role="alert"]').filter({ hasText: "Ошибка импорта" }).count(), 0);
    assert.equal(await page.locator('[data-testid="import-counters"]').count(), 1, "the checked list is on the screen");
    await shot(page, "commit-connection-lost", width);
  });

  test(`(${width}) 44.2 a 5xx to the write: the same words, the same recheck`, async () => {
    const { page, calls } = await open(writeThat({ status: 502, json: { detail: { message: "Bad gateway" } } }), { width });
    await page.getByRole("button", { name: COMMIT }).click();
    const line = page.locator('[data-testid="import-commit-lost"]');
    await line.waitFor();
    assert.equal(text(await line.innerText()), WRITE_LOST);
    assert.deepEqual(order(calls), ["preview", "commit", "preview"]);
    assert.equal(await page.locator('[role="alert"]').count(), 0, "no red «Ошибка импорта» / server words of a 502");
  });

  test(`(${width}) 44.2 409 «import in progress»: the server's words as they are and «Проверить», which looks at the file again`, async () => {
    const words = Q.read("x_import_in_progress").body.detail;
    const { page, calls } = await open(writeThat({ status: 409, json: { detail: words } }), { width });
    await page.getByRole("button", { name: COMMIT }).click();
    const line = page.locator('[data-testid="import-commit-busy"]');
    await line.waitFor();
    assert.ok(text(await line.innerText()).startsWith(words.message), "the server's words");
    assert.ok(await inView(line));
    assert.deepEqual(order(calls), ["preview", "commit"], "nothing is checked by itself while the other write is on");
    await shot(page, "commit-in-progress", width);
    await line.getByRole("button", { name: "Проверить" }).click();
    await page.waitForFunction(() => !document.querySelector('[data-testid="import-commit-busy"]'));
    assert.deepEqual(order(calls), ["preview", "commit", "preview"]);
  });
}
