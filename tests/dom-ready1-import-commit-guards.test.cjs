// READY-1 ALGO-80 44.1-44.2 (checks of the code by Opus): the mass buttons wait while the server counts the answers (and never touch a row whose answer is not yet counted); a write without an answer / with 5xx / with 409
// says what happened and what to do, in the window, at once.  The REAL ImportModal in a real DOM; the server is played from the samples (secondList = s2 -> s7 -> s5 extended; s5 for the write).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const { plain: text } = require("./helpers/server-words.cjs");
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
    assert.deepEqual(Q.plainAnswers({ r: written.answers[String(row4)] }).r, { who: "new", second_group: null }, "row 4: «Новый ученик», no consent for the second group");
    assert.equal(calls.filter((c) => c.path === "/auth/org/import/commit").length, 1);
  });
}

const base = () => Q.load("preview_s5_answered");
const LOST_CHECKED = "Связь прервалась во время записи. Файл проверен заново — ниже то, что ещё не записано.";
const LOST_DONE = "Связь прервалась во время записи. Файл проверен заново — всё уже записано.";
/** The write answers `first`; the next previews are the sample `again` (the file as the server sees it after the write), the SECOND one waits for `gate()` when given. */
function writeThat(first, { again = base(), gate = null } = {}) {
  const server = Q.server(base());
  const repeat = Q.server(again);
  let previews = 0;
  return async (request) => {
    if (request.path === "/auth/org/import/commit") return first;
    if (request.path === "/auth/org/import/preview") { previews += 1; if (previews >= 2) { if (gate) await gate(); return repeat(request); } }
    return server(request);
  };
}
const order = (calls) => calls.filter((c) => /import\/(commit|preview)$/.test(c.path)).map((c) => c.path.split("/").pop());
const box = (locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(); return { y: r.top, b: r.bottom }; });

for (const width of [1280, 375]) {
  for (const [what, first] of [["no answer to the write (a cut line)", { abort: true }], ["a 5xx to the write", { status: 502, json: { detail: { message: "Bad gateway" } } }]]) {
    test(`(${width}) 44.2 / 45.2 ${what}: «Связь прервалась…» over the list while the file is checked again, then «…ниже то, что ещё не записано»; no red «Ошибка импорта»`, async () => {
      let release; const held = new Promise((resolve) => { release = resolve; });
      const { page, calls } = await open(writeThat(first, { gate: () => held }), { width });
      await page.getByRole("button", { name: COMMIT }).click();
      const line = page.locator('[data-testid="import-commit-lost"]');
      await line.waitFor();
      assert.equal(text(await line.innerText()), WRITE_LOST, "state 1: the check is on");
      assert.ok(await inView(line), "the line is in the window without scrolling");
      const top = await box(line);
      assert.ok(top.y >= (await box(page.locator('[data-testid="import-counters"]'))).b - 1, "the line stands right under the counters ...");
      assert.ok(top.b <= (await box(page.locator('[data-testid="import-matches"]'))).y + 1, "... over the list (where «данные изменились» stands), not under the warnings");
      if (what.startsWith("no answer")) await shot(page, "commit-connection-lost-checking", width);
      release();
      await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.trim() === words, LOST_CHECKED);
      assert.deepEqual(order(calls), ["preview", "commit", "preview"], "the preview of the same file follows the write at once");
      assert.equal(await page.locator('[role="alert"]').count(), 0);
      assert.equal(await page.locator('[data-testid="import-counters"]').count(), 1, "the checked list is on the screen");
      assert.ok(await inView(page.locator('[data-testid="import-commit-lost"]')));
      assert.equal(await page.getByRole("button", { name: COMMIT }).isDisabled(), false, "something is left to write: the button works");
      if (what.startsWith("no answer")) await shot(page, "commit-connection-lost-checked", width);
    });
  }

  test(`(${width}) 45.2 the file looked at again has nothing to write (the sample s1 of the repeat): «…всё уже записано», 48.3: «Закрыть» is the main button of the footer (no «Подтвердить импорт», no reason, nothing but the text in the notice) and closes the window`, async () => {
    const again = Q.load("preview_s1_repeat");
    assert.equal(again.counts.students_enrolled, 0, "the sample: nothing to add");
    const { page } = await open(writeThat({ abort: true }, { again }), { width });
    await page.getByRole("button", { name: COMMIT }).click();
    const line = page.locator('[data-testid="import-commit-lost"]');
    await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.includes(words), "всё уже записано");
    assert.equal(text(await line.innerText()), LOST_DONE, "the notice is the text only");
    assert.equal(await line.locator("button").count(), 0);
    assert.equal(await page.locator('[data-testid="import-changed"]').count(), 0, "everything is written: no «Данные в центре изменились» next to it (the centre changed by our own write)");
    assert.equal(await page.getByRole("button", { name: COMMIT }).count(), 0, "no disabled «Подтвердить импорт»");
    assert.equal(await page.locator('[data-testid="import-commit-reason"]').count(), 0, "no reason «Записывать нечего…»");
    assert.ok(await inView(line));
    await shot(page, "commit-connection-lost-done", width);
    await page.getByRole("button", { name: "Закрыть — файл записан", exact: true }).click();
    assert.equal(await page.evaluate(() => window.__closed === true), true, "the window closes at once - what was to be written is written (no question «Закрыть без записи?»)");
    assert.equal(await page.evaluate(() => window.__imported), 1, "the lists of the centre are refreshed");
  });

  test(`(${width}) 44.2 / 46.4 409 «import in progress»: the server's words over the list with «Проверить»; «Подтвердить импорт» is off with the reason until the file is checked again`, async () => {
    const words = Q.read("x_import_in_progress").body.detail;
    const { page, calls } = await open(writeThat({ status: 409, json: { detail: words } }), { width });
    await page.getByRole("button", { name: COMMIT }).click();
    const line = page.locator('[data-testid="import-commit-busy"]');
    await line.waitFor();
    assert.ok(text(await line.innerText()).startsWith(words.message), "the server's words");
    assert.equal(await line.getAttribute("data-variant"), "info", "48.4: an informing notice, like the cut line (not the yellow warning)");
    assert.ok(await inView(line));
    assert.deepEqual(order(calls), ["preview", "commit"], "nothing is checked by itself while the other write is on");
    assert.equal(await page.getByRole("button", { name: COMMIT }).isDisabled(), true, "46.4: pressing it again would give the same refusal");
    assert.equal(text(await page.locator('[data-testid="import-commit-reason"]').innerText()), "Сначала проверьте файл ещё раз — нажмите «Проверить»");
    await shot(page, "commit-in-progress", width);
    await line.getByRole("button", { name: "Проверить" }).click();
    await page.waitForFunction(() => !document.querySelector('[data-testid="import-commit-busy"]'));
    assert.deepEqual(order(calls), ["preview", "commit", "preview"]);
    assert.equal(await page.locator('[data-testid="import-commit-reason"]').count(), 0);
    assert.equal(await page.getByRole("button", { name: COMMIT }).isDisabled(), false, "after «Проверить» the write is possible again");
  });
}
