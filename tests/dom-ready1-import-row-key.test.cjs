// READY-1 ALGO-80 step 5, S-O / S-W (SPEC 51.1, 51.2, 51.7, 50.1, 62.1-62.5, the limit of the write): the answer «Новый ученик» does not outlive a change in the centre: since S-W the SERVER decides (the answer carries the `key` of its row;
// the stand plays 62.1: `dropped_rows` of a count, `QUESTIONS_CHANGED` + `changed_rows` of a write) and the screen takes off exactly the rows it names; the write that is still on,
// the cards of comparison in portions, the pairs of mass buttons on a phone, the wait for a long write.  The REAL ImportModal in a real DOM; the server is played from the REAL samples
// (c3v_preview_s2_matches before, c3v_preview_s10_after_write after a write, c3v_commit_questions_changed for the refusal); the stand writes no words of its own.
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
const HEAD = "Данные в центре изменились, пока окно было открыто.";
const ROW3 = `${HEAD} Ответ в строке 3 снят — проверьте его.`;
const dialog = (page) => page.locator('[role="dialog"]');
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const cardOf = (page, n) => page.locator(`[data-testid="import-match"][data-row="${n}"]`);
const commitButton = (page) => page.getByRole("button", { name: COMMIT });
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } };
async function open(answer, { width = 1280, today = null, height = null } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer, { width, height: height ?? (width === 375 ? 5200 : 3600), today });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const previews = (calls) => calls.filter((c) => c.path === "/auth/org/import/preview");
const commits = (calls) => calls.filter((c) => c.path === "/auth/org/import/commit");
const counter = async (page, index) => Number(await page.locator('[data-testid="import-counters"] li b').nth(index).innerText());
const NEW = /^Новый ученик/;

/** The file of two rows «Иванов Иван» as the server shows it right AFTER its own write, when the person's answer is not given: the sample s10 with row 3 as the server counts it for no answer (it asks, the words of the sample s2 for such a row). */
function s10Unanswered() {
  const out = Q.load("preview_s10_after_write");
  const asks = Q.load("preview_s2_matches").review.find((r) => r.row === 3);
  const row = out.review.find((r) => r.row === 3);
  Object.assign(row, { chosen: null, chosen_by: null, required: true, summary: "", result: asks.result, situation: asks.situation, situation_title: asks.situation_title });
  // the server of 43f92c6 lists BOTH rows of its own sample as «already here»: with row 3 asking again, the groups are the ones of the sample s2 (a card of «similar» and one folded row) - the words are the sample's
  const similar = Q.load("preview_s2_matches").situations.find((one) => one.key === "similar");
  const already = out.situations.find((one) => one.key === "already_here");
  const own = similar.actions.find((action) => action.label === "Новые ученики");
  out.situations = [
    { ...similar, count: 1, actions: [{ ...own, scope_text: "Для всех 1:", result_text: "Добавим 1 нового ученика", answers: { 3: { ...own.answers[3], key: row.row_key } } }] },
    { ...already, count: 1, title: already.title.replace(/\d+/, "1") },
  ];
  out.review.find((r) => r.row === 2).situation_title = out.situations[1].title;
  out.counts = { ...out.counts, students_new: 0, students_enrolled: 0, students_pending: 1, students_unchanged: 1 };      // S-X3 (67.1): row 3 asks again - only row 2 is «уже в группе»
  return out;
}

/** The first two rows of the sample s2 (the file of two «похожих» rows): when both are answered nothing else waits, the write is open. */
function twoRows() {
  const out = Q.load("preview_s2_matches");
  out.review = out.review.filter((r) => r.row <= 3);
  out.situations = out.situations.filter((one) => one.key === "similar").map((one) => ({ ...one, count: 2 }));
  out.counts = { ...out.counts, students_total: 2, students_pending: 2, students_unchanged: 0, students_existing: 2, students_new: 0, students_enrolled: 0 };
  return out;
}

for (const width of [1280, 375]) {
  test(`(${width}) 51.1 A: the write went through and its answer was lost (a cut line) - the check again drops «Новый ученик», the row shows the matched student, nothing promises a duplicate, the next write carries no «new»`, async () => {
    const before = twoRows();
    const afterWrite = Q.load("preview_s10_after_write");
    const fresh = s10Unanswered();
    let wrote = false;
    // 62.1: after the write the plan the server counts has the new keys of the rows (`fresh` = the file as the server shows it right AFTER its own write): the old answers are named in `dropped_rows`
    const server = Q.server(before, {
      current: () => (wrote ? fresh : before),
      after: (decisions) => (wrote ? Q.exact(Q.reflect(fresh, decisions)) : null),
    });
    const answer = (request) => {
      if (request.path === "/auth/org/import/commit" && !wrote) { wrote = true; return { abort: true }; }   // the server wrote, the line was cut
      return server(request);
    };
    const { page, calls } = await open(answer, { width });
    await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
    await cardOf(page, 2).getByRole("radio", { name: NEW }).click(); await settle(page);
    assert.equal(await page.locator('[data-testid="import-matches-checked"]').count(), 1, "both answers are given: «Совпадения проверены»");
    // 51.1: the second recount carries both answers; the write: the line is cut
    await page.getByRole("button", { name: COMMIT }).click();
    await page.waitForFunction(() => /ниже то, что ещё не записано/.test(document.querySelector('[data-testid="import-commit-lost"]')?.textContent ?? ""));
    await settle(page);
    // 63.2: ONE notice for the cut line of the person's own write: the cut, the new check, the row that waits again (62.5 в) - not a second «данные изменились» (the person's own write moved the plan)
    assert.equal(text(await page.locator('[data-testid="import-commit-lost"]').innerText()), "Связь прервалась во время записи. Файл проверен заново — ниже то, что ещё не записано. Ответ в строке 3 снят — проверьте его.", "row 2 stands «уже в группе» by the write itself - not named");
    assert.equal(await page.locator('[data-testid="import-changed"]').count(), 0, "no second notice «Данные в центре изменились…»");
    assert.equal(await page.locator('[data-testid="import-matches-checked"]').count(), 0, "the list is open, not «Совпадения проверены»");
    assert.equal(await cardOf(page, 3).getByRole("radio", { name: NEW }).isChecked(), false, "row 3: the answer «Новый ученик» is dropped");
    assert.equal(await cardOf(page, 2).count(), 0, "row 2 is not a question any more (it stands in «Уже в этой группе»)");
    assert.equal(await counter(page, 0), 0, "«Будет добавлено» promises no duplicate");
    assert.equal(await counter(page, 1), 1, "S-X3 (67.1): «Уже в группах» = 1 - only row 2 stands in its group; row 3 asks again and is not counted there");
    assert.equal(await page.locator('[data-testid="import-commit-lost"]').innerText().then((t) => /всё уже записано/.test(t)), false, "something is left to answer: not «всё уже записано»");
    assert.equal(await commitButton(page).isDisabled(), true, "row 3 asks again: the write is closed");
    assert.equal(await page.locator('[data-testid="import-already"]').count(), 1, "row 2 is «уже в группе» by the default of the server");
    assert.deepEqual(previews(calls).at(-1) && Q.decisionsOf(previews(calls).at(-1)).answers, {}, "the last count carries no answer of the old state");
    await shot(page, "after-write-recheck", width);
    // the person answers by the card of the server: he is the student of the group already - nothing is left to write, and no request carries «new» after the drop
    await cardOf(page, 3).getByRole("radio", { name: /^Это он — из группы «7/ }).click(); await settle(page);
    await page.waitForFunction(() => /всё уже записано/.test(document.querySelector('[data-testid="import-commit-lost"]')?.textContent ?? ""));
    assert.equal(await commitButton(page).count(), 0, "nothing to write: the main button is «Закрыть»");
    assert.equal(await page.locator('[data-testid="import-changed"]').count(), 0, "everything is written: the notice of the change goes");
    assert.equal(commits(calls).length, 1, "no second write: no duplicate");
    const lastTwo = previews(calls).slice(-2).map((c) => Q.decisionsOf(c).answers);
    assert.ok(lastTwo.every((answers) => Object.values(answers).every((a) => a.who !== "new")), `no «new» in the counts after the drop: ${JSON.stringify(lastTwo)}`);
    assert.match(lastTwo.at(-1)["3"].who, /^student:/);
  });

  test(`(${width}) 51.1 B (62.5): QUESTIONS_CHANGED after the neighbour wrote - the server names row 3 (`+"`changed_rows`"+`): its answer «Новый ученик» is dropped, the server's words and the number stand over the open list, the count goes without it`, async () => {
    const before = twoRows();
    const neighbour = Q.clone(before);
    neighbour.review.find((r) => r.row === 3).row_key = "the-neighbour-wrote-row-3";
    neighbour.plan_token = "b".repeat(64);
    let refused = false;
    const server = Q.server(before, { current: () => (refused ? neighbour : before), after: (decisions) => (refused ? Q.exact(Q.reflect(neighbour, decisions)) : null) });
    const { page, calls } = await open(server, { width });
    await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
    await cardOf(page, 2).getByRole("radio", { name: NEW }).click(); await settle(page);
    refused = true;
    await commitButton(page).click();
    await page.waitForSelector('[data-testid="import-changed"]');
    await settle(page);
    const words = text(Q.load("commit_questions_changed").issues.find((i) => i.code === "QUESTIONS_CHANGED").message);
    assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), `${words} Ответ в строке 3 снят — проверьте его.`, "the server's words and the number of its `changed_rows`");
    assert.equal(await page.locator('[data-testid="import-matches-checked"]').count(), 0, "the list is open");
    assert.equal(await cardOf(page, 3).getByRole("radio", { name: NEW }).isChecked(), false, "the answer «Новый ученик» is dropped (the server named the row)");
    const last = Q.decisionsOf(previews(calls).at(-1));
    assert.equal(last.plan_token, neighbour.plan_token, "the count is for the new plan");
    assert.deepEqual(Object.keys(last.answers), ["2"], "the count carries no «new» of row 3");
    assert.equal(commits(calls).length, 1, "nothing is written by the refusal itself");
    assert.equal(await commitButton(page).isDisabled(), true, "the rows ask again");
    // 63.3: the counters follow the answers that are visible: row 2 is «Новый ученик» (one to add), row 3 asks again (one waits)
    assert.equal(await counter(page, 0), 1, "«Будет добавлено»: row 2 is a new student");
    assert.equal(await page.locator('[data-testid="import-pending"] b').innerText(), "1", "«Нужен ответ»: row 3");
    await shot(page, "changed-answers-dropped", width);
  });

  test(`(${width}) 51.1 В (62.5): an ordinary count after the neighbour's write (no refusal) - the server names row 3 in `+"`dropped_rows`"+`: its answer is dropped, the answer of the row that did not change stays, the notice names the row`, async () => {
    const before = Q.load("preview_s2_matches");
    const neighbour = Q.clone(before);
    neighbour.review.find((r) => r.row === 3).row_key = "a-key-after-the-write-of-the-neighbour";
    let wrote = false;
    const server = Q.server(before, { current: () => (wrote ? neighbour : before), after: (decisions) => (wrote ? Q.exact(Q.reflect(neighbour, decisions)) : null) });
    const { page, calls } = await open(server, { width });
    await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
    wrote = true;                                   // the neighbour wrote while this person was thinking
    await cardOf(page, 2).getByRole("radio", { name: NEW }).click(); await settle(page);
    await page.waitForSelector('[data-testid="import-changed"]');
    assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), ROW3);
    assert.equal(await cardOf(page, 3).getByRole("radio", { name: NEW }).isChecked(), false, "row 3: the server named it - the answer is dropped");
    assert.equal(await page.locator('[data-testid="import-match-folded"][data-row="2"]').count(), 1, "row 2: not named - the answer of the person stays (the row is its summary line)");
    const last = Q.decisionsOf(previews(calls).at(-1));
    assert.deepEqual(Object.keys(last.answers), ["2"], "the count that follows carries the answer of row 2 only");
    assert.equal(await commitButton(page).isDisabled(), true, "row 3 asks again: the write is closed");
  });
}

for (const width of [1280, 375]) test(`(${width}) 51.2 «import_running»: the preview that says a write of the centre is on - «Запись ещё идёт…» with «Проверить», the write is closed with the reason; «Проверить» looks again`, async () => {
  const done = Q.load("preview_s5_answered");
  const running = { ...Q.clone(done), import_running: true };
  let again = false;
  const { page, calls } = await open((request) => (request.path === "/auth/org/import/preview" ? { json: again ? done : running } : null), { width });
  const line = page.locator('[data-testid="import-commit-busy"]');
  await line.waitFor();
  assert.ok(text(await line.innerText()).startsWith("Запись ещё идёт. Подождите и проверьте файл ещё раз"));
  assert.equal(await commitButton(page).isDisabled(), true);
  assert.equal(text(await page.locator('[data-testid="import-commit-reason"]').innerText()), "Сначала проверьте файл ещё раз — нажмите «Проверить»");
  await shot(page, "import-running", width);
  again = true;
  await line.getByRole("button", { name: "Проверить" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="import-commit-busy"]'));
  assert.equal(await commitButton(page).isDisabled(), false, "the write is possible when nothing is on");
  assert.equal(previews(calls).length, 2);
});

test("51.2 (г) nothing to add but rows still wait («students_pending»): after a cut write the screen does not say «всё уже записано»", async () => {
  const waiting = Q.clone(Q.load("preview_s1_repeat"));
  waiting.counts = { ...waiting.counts, students_pending: 2 };
  let wrote = false;
  const answer = (request) => {
    if (request.path === "/auth/org/import/commit") { wrote = true; return { abort: true }; }
    return request.path === "/auth/org/import/preview" ? { json: wrote ? waiting : Q.load("preview_s5_answered") } : null;
  };
  const { page } = await open(answer);
  await commitButton(page).click();
  await page.waitForFunction(() => /ниже то, что ещё не записано|всё уже записано/.test(document.querySelector('[data-testid="import-commit-lost"]')?.textContent ?? ""));
  const words = text(await page.locator('[data-testid="import-commit-lost"]').innerText());
  assert.match(words, /ниже то, что ещё не записано/);
  assert.doesNotMatch(words, /всё уже записано/);
});

for (const width of [1280, 375]) {
  test(`(${width}) 51.7 the cards of comparison come in portions of 50 with «Ещё N»; «К следующему» opens the portion that holds the next row; the DOM stays small`, async () => {
    const list = Q.cardsList(120, { answeredFirst: 70 });
    const { page } = await open(Q.server(list), { width });
    const cards = () => page.locator('[data-testid="import-match"]');
    assert.equal(await cards().count(), 50, "50 cards at once");
    const more = page.locator('[data-testid="import-more"]');
    assert.equal(text(await more.innerText()), "Ещё 50");
    // the first waiting row is the 71st: it is behind the second portion
    await page.getByRole("button", { name: "К следующему" }).click();
    await page.waitForFunction(() => document.querySelectorAll('[data-testid="import-match"]').length === 100);
    assert.equal(await page.locator(`[data-testid="import-match"][data-row="${list.review[70].row}"]`).count(), 1, "the portion with the next row is open");
    assert.equal(text(await more.innerText()), "Ещё 20", "the last portion is what is left");
    await more.click();
    assert.equal(await cards().count(), 120);
    assert.equal(await more.count(), 0);
  });
}

test("50.1 on a phone a pair of mass buttons of one caption that fits the width stands in ONE row; a column only when the pair is wider than the place", async () => {
  const { page } = await open(Q.server(Q.wide()), { width: 375 });     // the mixed list of the frames (`mixed-before`): the group «Уже ходят в другие группы» has «Не добавлять никого» + «Добавить всех 4»
  const rows = page.locator('[data-testid="import-actions-row"]');
  let pairs = 0;
  for (let i = 0; i < (await rows.count()); i += 1) {
    const buttons = rows.nth(i).locator("button");
    if ((await buttons.count()) < 2) continue;
    pairs += 1;
    const probe = await buttons.evaluateAll((els) => {
      const place = els[0].parentElement.getBoundingClientRect().width;
      const tops = els.map((el) => Math.round(el.getBoundingClientRect().top));
      const natural = els.map((el) => el.getBoundingClientRect().width);     // a button that stands alone in its line has the width of its words
      return { place, tops, natural };
    });
    const fits = probe.natural.reduce((a, b) => a + b, 0) + 8 * (probe.natural.length - 1) <= probe.place;
    const sameRow = probe.tops.every((t) => t === probe.tops[0]);
    assert.equal(sameRow, fits, `pair ${i}: in one row = ${sameRow}, fits = ${fits} (${probe.natural.map(Math.round)} of ${Math.round(probe.place)})`);
  }
  assert.ok(pairs > 0, "the second step shows a pair of buttons under one caption");
});

/** The write that the server answers late: `held` is released by the test.  The clock of the page is the test's (Playwright `clock`): a limit of the screen is a timer of the page. */
function slowWrite(release) {
  const base = Q.load("preview_s5_answered");
  return Q.server(base, { commit: (decisions, request, state) => release.then(() => ({ json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } })) });
}
test("the write of an import answered on the 40th second: the screen waits for it and says «Готово», not «Связь прервалась» (the proxy waits 120 s)", async () => {
  let let_go; const release = new Promise((resolve) => { let_go = resolve; });
  const { page } = await open(slowWrite(release));
  await page.clock.install();
  await commitButton(page).click();
  await page.waitForFunction(() => /Записываем/.test(document.body.innerText));
  await page.clock.runFor(40_000);
  assert.equal(await page.locator('[data-testid="import-commit-lost"]').count(), 0, "40 s: the screen still waits");
  assert.match(await dialog(page).innerText(), /Записываем/);
  let_go();
  await page.waitForSelector('[data-testid="import-outcome"]');
  assert.equal(await page.locator('[data-testid="import-commit-lost"]').count(), 0);
});

test("the write of an import with no answer for 125 s: the limit of the screen ends the wait like a cut line - «Связь прервалась. Запись могла пройти — проверяем файл ещё раз», the file is checked again", async () => {
  let let_go; const release = new Promise((resolve) => { let_go = resolve; });
  const { page, calls } = await open(slowWrite(release));
  await page.clock.install();
  await commitButton(page).click();
  await page.waitForFunction(() => /Записываем/.test(document.body.innerText));
  await page.clock.runFor(124_000);
  assert.equal(await page.locator('[data-testid="import-commit-lost"]').count(), 0, "124 s: not yet");
  await page.clock.runFor(2_000);
  await page.waitForSelector('[data-testid="import-commit-lost"]');
  await page.waitForFunction(() => /ниже то, что ещё не записано|всё уже записано/.test(document.querySelector('[data-testid="import-commit-lost"]')?.textContent ?? ""));
  assert.equal(previews(calls).length, 2, "the file was checked again");
  let_go();
});

for (const width of [1280, 375]) {
  test(`(${width}) 51.7 frame: 60 cards - the first 50 and «Ещё 10» under them (a window of the screen's height, the list scrolled to the button)`, async () => {
    const { page } = await open(Q.server(Q.cardsList(60)), { width, height: 900 });
    const more = page.locator('[data-testid="import-more"]');
    assert.equal(text(await more.innerText()), "Ещё 10");
    await more.scrollIntoViewIfNeeded();
    await shot(page, "cards-paged", width);
  });
}
