// READY-1 ALGO-80 41.2-41.3: the mass buttons of the second step of the import list - in a real DOM (the REAL ImportModal; the server is played by the test from the REAL samples `s2` -> `s7_second_pending` -> `s5_answered`
// extended to N rows by `secondList`, with the words and the plural forms of the server's `import_review_texts.py`).
//  41.3 a button shows when its map covers 3 rows and more AND applying it changes an answer (the map is not already in the answers, with the defaults of the server); the line of the last applied action («Считаем этих N учениками центра · Отменить»)
//       stands NEXT TO the new actions (not instead of them); «Отменить» gives back the answers that were before the last applied action; no case by the key of a situation.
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
const dialog = (page) => page.locator('[role="dialog"]');
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const group = (page) => page.locator('[data-testid="import-group"][data-situation="similar"]');
const buttons = async (page) => (await group(page).locator('[data-testid="import-actions"] button').allInnerTexts()).map(text);
const captions = async (page) => (await group(page).locator('[data-testid="import-actions"] p').allInnerTexts()).map(text);
const left = async (page) => ((await page.locator('[data-testid="import-left"] span').count()) ? text(await page.locator('[data-testid="import-left"] span').innerText()) : "");
const box = (locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; });
const shot = async (page, name, width) => {
  assert.doesNotMatch(text(await dialog(page).innerText()), Q.PLACEHOLDER_WORDS, `${name}-${width}: a raw template of the sample on the screen`);
  if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); }
};
async function whole(page) {
  const bad = await page.evaluate(() => {
    const scope = document.querySelector('[role="dialog"]').getBoundingClientRect();
    const out = [];
    document.querySelectorAll('[role="dialog"] *').forEach((el) => { const r = el.getBoundingClientRect(); if (r.width > 0 && (r.right > scope.right + 1 || r.left < scope.left - 1)) out.push(`${el.tagName}.${String(el.className).slice(0, 30)}`); });
    if (document.documentElement.scrollWidth > window.innerWidth) out.push("page scrolls sideways");
    return out.slice(0, 6);
  });
  assert.deepEqual(bad, []);
}
async function open(base, { width = 1280, after, commit } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", Q.server(base, { after, commit }), { width, height: width === 375 ? 5200 : 3600 });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const lastPreview = (calls) => Q.decisionsOf(calls.filter((c) => c.path === "/auth/org/import/preview").at(-1));
const N = 4;
const actionsOf = (list, answers) => list.state(answers).situations[0].actions;

for (const width of [1280, 375]) {
  test(`(${width}) 41.3 s2 -> s7 -> s5: after «Это они» the actions of the second step stand under the line of the result; «Добавить всех ${N}» answers every row, «Осталось ответить» falls by ${N}; «Отменить» gives back the state after «Это они»`, async () => {
    const list = Q.secondList(N);
    const [same, fresh] = actionsOf(list, {});
    const mapAfterSame = same.answers;
    const second = actionsOf(list, mapAfterSame).slice(2);
    assert.deepEqual(second.map((a) => a.label), [`Добавить всех ${N}`, "Не добавлять никого"], "the server gives the two actions of the second step once rows with «Это он» wait");
    const { page, calls } = await open(list.before, { width, after: list.after });
    assert.deepEqual(await buttons(page), [same.label, fresh.label], "before: the two actions of the first step");
    assert.equal(await left(page), `Осталось ответить: ${N}`);

    // «Это они»: the line of the result AND the actions that still change something (the map of «Это они» is already in the answers: its button is gone)
    await group(page).getByRole("button", { name: same.label }).click(); await settle(page);
    assert.deepEqual(lastPreview(calls).answers, mapAfterSame, "the request carries the map of the server");
    const applied = page.locator('[data-testid="import-applied"]');
    assert.equal(text(await applied.innerText()), text(`${same.result_text} Отменить`), "the words of the server, «Отменить» to the right");
    assert.deepEqual(await buttons(page), [fresh.label, ...second.map((a) => a.label)], "«Это они» is in the answers - hidden; «Новые ученики» changes them - shown; both of the second step are there");
    assert.deepEqual(await captions(page), [fresh.scope_text, second[0].scope_text], "45.1: one caption per scope - the two buttons of the second step stand under ONE caption in one row");
    const lines = group(page).locator('[data-testid="import-actions-row"]');
    assert.equal(await lines.count(), 2);
    assert.equal(await lines.nth(0).locator("button").count(), 1);
    assert.equal(await lines.nth(1).locator("button").count(), 2);
    const [one, two] = [await box(lines.nth(1).locator("button").nth(0)), await box(lines.nth(1).locator("button").nth(1))];
    if (width === 1280) assert.ok(Math.abs(one.y - two.y) <= 1 && one.h <= 50 && two.h <= 50, "46.3: the two buttons in one row, no word breaks");
    assert.equal(second[0].scope_text, `Для ${N}, у кого выбрано «Это он»:`);
    const [line, acts] = [await box(applied), await box(group(page).locator('[data-testid="import-actions"]'))];
    assert.ok(acts.y >= line.b - 1, "the actions stand under the line of the result, not instead of it");
    assert.equal(await page.locator('[data-testid="import-second"]').count(), N, "every row asks its second question");
    assert.equal(await left(page), `Осталось ответить: ${N}`);
    await whole(page); await shot(page, "second-step", width);

    // «Добавить всех N»: the map keeps the `who` of each row and puts `add:<id>`; the line of the result is the new one
    const addAll = second[0];
    await group(page).getByRole("button", { name: addAll.label }).click(); await settle(page);
    const sent = lastPreview(calls).answers;
    assert.deepEqual(sent, addAll.answers);
    for (const row of list.rows) assert.deepEqual(Q.plainAnswers({ r: sent[String(row.row)] }).r, { who: row.options[0].key, second_group: `add:${row.options[0].key.replace("student:", "")}` }, `row ${row.row}`);
    assert.equal(text(await applied.innerText()), text(`${addAll.result_text} Отменить`));
    assert.equal(await left(page), "", `«Осталось ответить» fell by ${N}: nothing is left`);
    assert.equal(await page.getByRole("button", { name: addAll.label }).count(), 0, "the action already in the answers is not shown");
    await whole(page); await shot(page, "second-step-applied", width);

    // «Отменить» of the second step: the answers that were before it (after «Это они»), the second question is open again, the second step is offered again
    await applied.getByRole("button", { name: "Отменить" }).click(); await settle(page);
    assert.deepEqual(lastPreview(calls).answers, mapAfterSame, "the state after «Это они» is back");
    assert.equal(await left(page), `Осталось ответить: ${N}`);
    assert.equal(await page.locator('[data-testid="import-second"]').count(), N);
    assert.deepEqual(await buttons(page), [fresh.label, ...second.map((a) => a.label)]);
    await page.close();
  });
}

test("41.2 the write carries `second_group: add:<id>` of the student of each row after «Добавить всех N»", async () => {
  const list = Q.secondList(N);
  const [same] = actionsOf(list, {});
  const addAll = actionsOf(list, same.answers)[2];
  let written = null;
  const { page, calls } = await open(list.before, { after: list.after, commit: (decisions, request, state) => { written = decisions; return { json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } }; } });
  await group(page).getByRole("button", { name: same.label }).click(); await settle(page);
  await group(page).getByRole("button", { name: addAll.label }).click(); await settle(page);
  assert.equal(await page.getByRole("button", { name: COMMIT }).isDisabled(), false, "nothing is left to answer");
  await page.getByRole("button", { name: COMMIT }).click();
  await page.waitForSelector('[data-testid="import-outcome"]');
  assert.deepEqual(written.answers, addAll.answers);
  for (const row of list.rows) assert.equal(written.answers[String(row.row)].second_group, `add:${row.options[0].key.replace("student:", "")}`);
  assert.equal(calls.filter((c) => c.path === "/auth/org/import/commit").length, 1);
});

test("41.3 an action whose map is already in the answers is not shown (a stand that keeps offering it): by the buttons and by the hand alike; the other action of the step stays", async () => {
  const list = Q.secondList(N);
  const [same] = actionsOf(list, {});
  const offered = actionsOf(list, same.answers);                     // the second step, offered at every count
  const [addAll, none] = offered.slice(2);
  const keep = (decisions) => { const state = list.after(decisions); state.situations[0].actions = offered.concat(actionsOf(list, {}).slice(0, 2)).filter((a, i, all) => all.findIndex((b) => b.label === a.label) === i); return state; };
  const { page } = await open(list.before, { after: keep });
  await group(page).getByRole("button", { name: same.label }).click(); await settle(page);
  // by the hand: «Добавить» in every row's second question
  for (const row of list.rows) {
    await page.locator(`[data-testid="import-match"][data-row="${row.row}"]`).getByRole("radio", { name: new RegExp("^Добавить") }).click(); await settle(page);
  }
  await page.locator('[data-testid="import-matches-checked"]').getByRole("button", { name: "Изменить" }).click();   // every row is answered: the list is folded to one line
  const shown = await buttons(page);
  assert.equal(shown.includes(addAll.label), false, "every row already says «Добавить»: the action changes nothing");
  assert.equal(shown.includes(none.label), true, "«Не добавлять никого» still changes the answers");
  assert.equal(shown.includes(same.label), false, "«Это они» is in the answers too");
});

test("41.3 the threshold: the real sample s7 (the second step for ONE row) has no button; the card asks the question itself", async () => {
  const s7 = Q.load("preview_s7_second_pending");
  const second = s7.situations.find((one) => one.key === "similar").actions.filter((a) => text(a.scope_text).includes("у кого выбрано «Это он»"));
  assert.equal(second.length, 2, "the server offers the second step at N = 1");
  assert.ok(second.every((a) => Object.keys(a.answers).length === 1));
  const { page } = await open(s7);
  assert.equal(await group(page).locator('[data-testid="import-actions"]').count(), 0, "N = 1: no button of the second step (and the maps of 1-2 rows of the first step are not shown either)");
  assert.equal(await page.getByRole("button", { name: /Добавить всех/ }).count(), 0);
  assert.equal(text(await page.locator('[data-testid="import-match"][data-row="2"] [data-testid="import-second"] p').innerText()), text(s7.review[0].second.question));
});

test("41.3 the pair of REAL samples s2 -> s7 -> s5: «Это он» opens the second question with the words of s7, the answer to it closes the list with the words of s5", async () => {
  const s2 = Q.load("preview_s2_matches"), s7 = Q.load("preview_s7_second_pending"), s5 = Q.load("preview_s5_answered");
  const row = s7.review.find((r) => r.row === 2);
  const after = (decisions) => (decisions.answers?.["2"]?.second_group ? s5 : decisions.answers?.["2"]?.who ? s7 : null);
  const { page } = await open(s2, { after });
  const card = page.locator('[data-testid="import-match"][data-row="2"]');
  await card.getByRole("radio", { name: new RegExp("^Это он") }).click(); await settle(page);
  assert.equal(text(await card.locator('[data-testid="import-second"] p').innerText()), text(row.second.question));
  assert.equal(await left(page), `Осталось ответить: ${s7.counts.students_pending}`);
  await card.getByRole("radio", { name: /^Добавить/ }).click(); await settle(page);
  assert.equal(await left(page), "", "the words of s5: nothing is left");
  assert.equal(await page.getByRole("button", { name: COMMIT }).isDisabled(), false);
});
