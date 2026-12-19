// READY-1 ALGO-80 SPEC 39 (the lead's second acceptance + the critic of the screens, 13.12): the list of the import window - in a real DOM (the REAL ImportModal, the server played by the test from the SAMPLES of the server).
//  39.2 a row whose answer on the screen differs from the answer the shown plan was counted for shows NO words of the server («Проверяем…»); «Нужен ответ» and «Осталось ответить» are ONE number; the stand answers a count with a REAL pair of samples
//  39.3 no raw template of a sample (`ADDED_ON`, `PLAN_TOKEN`, `STUDENT_n`) in the stand or on the screen; 39.4 the mass buttons only over a map of 3 rows and more; 39.5 the search of the fold has no autofocus
//  39.6 the `note` is a muted line of its own, no hanging word; 39.7 the phone: 16 px at the sides, a short name in one line, the captions of the counters in one line; 39.8 the weights, «Записываем…»; 39.9 the warnings by ONE rule.
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");

const ctx = setup(test);
const { plain: text } = require("./helpers/server-words.cjs");
const dialog = (page) => page.locator('[role="dialog"]');
const body = async (page) => text(await dialog(page).innerText());
const clone = Q.clone;
const BUSY = '[aria-busy="true"]';
const COMMIT = "Подтвердить импорт";
const COMMIT_BUTTON = (page) => page.getByRole("button", { name: COMMIT });
const S1 = () => Q.load("preview_s1_repeat");
const S2 = () => Q.load("preview_s2_matches");
const S3 = () => Q.load("preview_s3_group_a");
const S5 = () => Q.load("preview_s5_answered");
const NEW = "Новый ученик";
const isPreview = (c) => c.path === "/auth/org/import/preview";

async function open(base, { width = 1280, after, commit, answer } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer || Q.server(base, { after, commit }), { width, height: width === 375 ? 4200 : 3200 });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
/** The same server, but a count with `decisions` answers after `ms` (the person can look at the screen while it counts). */
const slow = (base, { after, ms = 700 } = {}) => {
  const inner = Q.server(base, { after });
  return async (request) => {
    if (isPreview(request) && Q.decisionsOf(request)) await new Promise((resolve) => setTimeout(resolve, ms));
    return inner(request);
  };
};
const card = (page, row) => page.locator(`[data-testid="import-match"][data-row="${row}"]`);
const shortRow = (page, row) => page.locator(`[data-testid="import-short"][data-row="${row}"]`);
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pick = (scope, label) => scope.locator("label").filter({ hasText: new RegExp(`^\\s*${esc(label)}\\s*$`) }).first().click();
const pickShort = (scope, label) => scope.getByRole("radio", { name: new RegExp(`^${label}( — |$)`) }).click();
const left = async (page) => (await page.locator('[data-testid="import-left"]').count()) ? text(await page.locator('[data-testid="import-left"] span').innerText()) : null;
const tile = async (page) => (await page.locator('[data-testid="import-pending"]').count()) ? text(await page.locator('[data-testid="import-pending"] b').innerText()) : null;
const box = (locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; });
const W = (sample) => {
  const shorts = sample.review.filter((x) => x.view === "short");
  return { sample, A: sample.review.find((x) => x.situation === "similar" && x.options.length === 2), X: shorts[0], Y: shorts[1] };
};
const afterFirst = (w, next) => (d) => (d.answers?.[String(w.A.row)]?.who ? next : null);

for (const width of [1280, 375]) {
  test(`(${width}) 39.2 «Это он»: until the count comes the row has no words of the server - «Проверяем…», no second step; «Нужен ответ» and «Осталось ответить» are one number; the count brings the second step`, async () => {
    const base = S2();
    const w = W(base);
    const s3 = S3();
    const { page } = await open(base, { width, answer: slow(base, { after: afterFirst(w, s3) }) });
    assert.equal(await left(page), `Осталось ответить: ${base.counts.students_pending}`);
    assert.equal(await tile(page), String(base.counts.students_pending));
    await pick(card(page, w.A.row), w.A.options[0].label);
    assert.equal(text(await card(page, w.A.row).locator('[data-testid="import-row-checking"]').innerText()), "Проверяем…");
    assert.equal(await card(page, w.A.row).locator('[data-testid="import-second"]').count(), 0, "no second step before the count");
    assert.equal(await card(page, w.A.row).locator('[data-testid="import-result"]').count(), 0, "no old result under the new answer");
    assert.equal(await left(page), `Осталось ответить: ${base.counts.students_pending - 1}`);
    assert.equal(await tile(page), String(base.counts.students_pending - 1), "the tile and the footer are one number");
    assert.equal(await card(page, w.A.row).locator('input[type="radio"]:checked').count(), 1, "the answer itself is on the screen");
    await settle(page);
    const row = s3.review.find((r) => r.row === w.A.row);
    assert.equal(await card(page, w.A.row).locator('[data-testid="import-row-checking"]').count(), 0);
    assert.equal(text(await card(page, w.A.row).locator('[data-testid="import-second"] p').innerText()), text(row.second.question), "the count brought the second step");
    assert.equal(await left(page), `Осталось ответить: ${s3.counts.students_pending}`);
    assert.equal(await tile(page), String(s3.counts.students_pending));
  });

  test(`(${width}) 39.2 the second answer: the words of the plan counted for the FIRST answer are not shown under the new one; the count brings the answered row`, async () => {
    const base = S3();
    const w = W(base);
    const s5 = Q.align(S5(), base);
    const { page } = await open(base, { width, answer: slow(base, { after: (d) => (d.answers?.[String(w.A.row)]?.second_group ? s5 : null) }) });
    const old = base.review.find((r) => r.row === w.A.row);
    assert.equal(await card(page, w.A.row).locator('[data-testid="import-second"]').count(), 1);
    await pick(card(page, w.A.row).locator('[data-testid="import-second"]'), "Не добавлять");
    const t = text(await card(page, w.A.row).innerText());
    assert.equal(await card(page, w.A.row).locator('[data-testid="import-row-checking"]').count(), 1);
    assert.ok(!t.includes(old.second.question) && !t.includes(old.result), `the words of the old plan are gone: ${t}`);
    assert.equal(await left(page), `Осталось ответить: ${base.counts.students_pending - 1}`);
    assert.equal(await tile(page), String(base.counts.students_pending - 1));
    await settle(page);
    assert.equal(await page.locator('[data-testid="import-row-checking"]').count(), 0);
    assert.equal(await page.locator('[data-testid="import-matches-checked"]').count(), 1, "everything answered: the list is checked");
  });

  test(`(${width}) 39.2 a short row with a note: the note is the server's words about the OLD answer - «Проверяем…» until the count`, async () => {
    const base = S2();
    base.review.find((r) => r.view === "short").note = "Это Иванов Иван — по строке 5 (уже в «Физике»). Если другой — измените строку 5";
    const w = W(base);
    const { page } = await open(base, { width, answer: slow(base) });
    assert.equal(await shortRow(page, w.X.row).locator('[data-testid="import-note"]').count(), 1);
    await pickShort(shortRow(page, w.X.row), "Не добавлять");
    assert.equal(await shortRow(page, w.X.row).locator('[data-testid="import-note"]').count(), 0);
    assert.equal(text(await shortRow(page, w.X.row).locator('[data-testid="import-row-checking"]').innerText()), "Проверяем…");
    await settle(page);
    assert.equal(await shortRow(page, w.X.row).locator('[data-testid="import-row-checking"]').count(), 0);
    assert.equal(await shortRow(page, w.X.row).locator('[data-testid="import-note"]').count(), 1, "the note comes back with the count");
  });
}

test("39.3 the stand puts plausible values in the placeholders of the samples: no `ADDED_ON`, `PLAN_TOKEN`, `STUDENT_n` in any sample, generated list or screen", async () => {
  const dir = path.join(__dirname, "fixtures", "logB");
  const names = fs.readdirSync(dir).filter((f) => /^c3v?_.*\.json$/.test(f)).map((f) => f.replace(/\.json$/, ""));
  assert.ok(names.length >= 10);
  for (const name of names) assert.doesNotMatch(JSON.stringify(Q.read(name)), Q.PLACEHOLDER_WORDS, name);
  for (const [name, sample] of [["shortList", Q.shortList(18).before], ["wide", Q.wide()], ["longNames", Q.longNames()]]) assert.doesNotMatch(JSON.stringify(sample), Q.PLACEHOLDER_WORDS, name);
  const one = Q.read("c3_preview_ok");
  assert.match(one.review[0].similar[0].text, /добавлен \d\d\.\d\d\.\d{4}$/, "a date, as the server writes it");
  assert.match(one.plan_token, /^[0-9a-f]{64}$/);
  const { page } = await open(one);
  await page.locator('[data-testid="import-match-folded"]').getByRole("button", { name: /^Ответить/ }).click();   // 48.1: the row that needs no answer is folded; its card holds the date
  const t = await body(page);
  assert.doesNotMatch(t, Q.PLACEHOLDER_WORDS);
  assert.match(t, /добавлен \d\d\.\d\d\.\d{4}/);
});

test("39.4 the mass buttons stand only when the map of the action covers 3 rows and more: 2 rows - none, 3 - both, one map of 2 and one of 3 - only the second", async () => {
  for (const [n, buttons] of [[2, 0], [3, 2]]) {
    const list = Q.shortList(n);
    const { page } = await open(list.before, { after: list.after });
    assert.equal(await page.locator('[data-testid="import-actions"] button').count(), buttons, `${n} rows`);
    assert.equal(await page.locator('[data-testid="import-short"]').count(), n);
    await page.close();
  }
  const base = Q.wide();
  const group = base.situations.find((x) => x.key === "similar");
  group.actions[1].answers = Object.fromEntries(Object.entries(group.actions[1].answers).slice(0, 2));
  const { page } = await open(base);
  const similar = page.locator('[data-testid="import-group"][data-situation="similar"]');
  assert.deepEqual((await similar.locator('[data-testid="import-actions"] button').allInnerTexts()).map(text), [group.actions[0].label]);
  assert.deepEqual((await similar.locator('[data-testid="import-actions"] p').allInnerTexts()).map(text), [group.actions[0].scope_text]);
  assert.equal(await page.locator('[data-situation="similar_row"] [data-testid="import-actions"]').count(), 0, "a group of one row has none");
});

test("39.5 «Уже в этой группе» opens without a focus in the search field (a phone would push its keyboard out)", async () => {
  for (const width of [1280, 375]) {
    const { page } = await open(S1(), { width });
    await page.locator('[data-testid="import-already"] button[aria-expanded]').click();
    const search = page.getByPlaceholder("Найти по имени");
    assert.equal(await search.count(), 1);
    assert.equal(await search.evaluate((el) => el === document.activeElement), false, "no focus in the search");
    assert.equal(await search.evaluate((el) => el.hasAttribute("autofocus")), false);
    assert.equal(await page.evaluate(() => document.activeElement?.tagName), "BUTTON", "the focus stays on the button that opened the fold");
    await page.close();
  }
});

for (const width of [1280, 375]) {
  test(`(${width}) 39.6 the note of a card is a muted line of its own under the data; the last line has more than one word`, async () => {
    const base = S2();
    const w = W(base);
    w.A.note = "Это Иванов Иван — по строке 5 (уже в «Физике»). Если другой — измените строку 5";
    const { page } = await open(base, { width });
    const note = card(page, w.A.row).locator('[data-testid="import-note"]');
    assert.equal(text(await note.innerText()), w.A.note);
    assert.equal(await card(page, w.A.row).locator('dl [data-testid="import-note"]').count(), 0);
    const [data, nb] = [await box(card(page, w.A.row).locator("dl")), await box(note)];
    assert.ok(nb.y >= data.b - 1, "under every line of the data");
    const lines = await note.evaluate((el) => {
      const range = document.createRange();
      const node = el.firstChild;
      const words = []; const re = /\S+/g; let m;
      while ((m = re.exec(node.textContent))) { range.setStart(node, m.index); range.setEnd(node, m.index + m[0].length); words.push(Math.round(range.getBoundingClientRect().top)); }
      const last = words[words.length - 1];
      return { count: new Set(words).size, lastLine: words.filter((t) => t === last).length };
    });
    assert.ok(lines.count === 1 || lines.lastLine >= 2, `a hanging word on the last line: ${JSON.stringify(lines)}`);
    assert.match(await note.evaluate((el) => getComputedStyle(el).textWrap || getComputedStyle(el).textWrapStyle || "pretty"), /pretty|balance/);
  });
}

test("39.7 a phone: the content of the window stands 16 px from the sides, three counters have their captions in one line, a short row has its name in one line", async () => {
  const list = Q.shortList(18);
  const withNames = clone(list.before);
  const { page } = await open(withNames, { width: 375, after: list.after });
  const d = await box(dialog(page));
  const c = await box(page.locator('[data-testid="import-counters"]'));
  // the window's own border is 1 px and the scroll of the body may take a few px on the right: the left edge is the exact measure (before 39.7 it was 24 + 1)
  assert.ok(c.x - d.x >= 16 && c.x - d.x <= 17.5 && d.r - c.r >= 16 && d.r - c.r <= 22, `16 px at the sides: ${Math.round(c.x - d.x)} / ${Math.round(d.r - c.r)}`);
  const row = shortRow(page, 21);
  assert.ok((await box(row.locator("p").first())).h <= 21, "a name of a usual length is one line");
  assert.ok((await box(row)).h <= 66, `the row is ${(await box(row)).h}`);
  await page.close();
  const s1 = await open(S1(), { width: 375 });
  const captions = await s1.page.locator('[data-testid="import-counters"] li span').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
  assert.equal(captions.length, 3);
  assert.ok(captions.every((h) => h <= 17), `the captions are one line: ${captions}`);
  await s1.page.close();
  const real = S2();
  const w = W(real);
  const two = await open(real, { width: 375 });
  for (const r of [w.X, w.Y]) assert.ok((await box(shortRow(two.page, r.row).locator("p").first())).h <= 21, `${r.full_name} in one line`);
});

test("39.8 the weights: the group titles stay bold (S-Z 5: no «Проверьте совпадения» line over them), the unchosen half of a switch is plain, «Изменить» / «Отменить» are medium; on the button during the write - «Записываем…»", async () => {
  const weight = (locator) => locator.evaluate((el) => Number(getComputedStyle(el).fontWeight));
  const wide = Q.wide();
  const w = W(wide);
  const { page } = await open(wide);
  assert.equal(await page.locator("h4", { hasText: "Проверьте совпадения" }).count(), 0, "S-Z 5: the plain heading line is gone (it was the weight 400 here); the group titles below stay bold");
  assert.ok((await weight(page.locator('[data-testid="import-group"] h5').first())) >= 600);
  await pickShort(shortRow(page, w.X.row), "Не добавлять"); await settle(page);
  assert.equal(await weight(shortRow(page, w.X.row).locator('[role="radio"][aria-checked="false"]')), 400);
  assert.ok((await weight(shortRow(page, w.X.row).locator('[role="radio"][aria-checked="true"]'))) >= 600);
  await page.getByRole("button", { name: "Не добавлять никого" }).click(); await settle(page);
  assert.equal(await weight(page.locator('[data-testid="import-applied"]').getByRole("button", { name: "Отменить" })), 500);
  const done = await open(S5());
  assert.equal(await weight(done.page.locator('[data-testid="import-matches-checked"]').getByRole("button", { name: "Изменить" })), 500);
  await done.page.locator('[data-testid="import-matches-checked"]').getByRole("button", { name: "Изменить" }).click();
  assert.equal(await weight(done.page.locator('[data-testid="import-match-folded"] button').first()), 500);
  await done.page.close();
  const slowWrite = async (d, r, state) => { await new Promise((resolve) => setTimeout(resolve, 1200)); return { json: { ...state, ok: true, credentials: [], created_groups: [], issues: [] } }; };
  const run = await open(S5(), { commit: slowWrite });
  await COMMIT_BUTTON(run.page).click();
  const button = run.page.locator("button", { hasText: "Записываем…" });
  await button.waitFor({ timeout: 1000 });
  assert.equal(await button.isDisabled(), true);
  assert.equal(await run.page.getByRole("button", { name: COMMIT }).count(), 0);
  await run.page.waitForSelector('[data-testid="import-outcome"]');
});

test("39.9 the warnings by ONE rule: rows wait (the footer has «Осталось ответить») - one folded line «Предупреждения: N»; nothing waits - the yellow notice is open; the same on every frame", async () => {
  const base = S2();
  const w = W(base);
  const done = Q.align(S5(), base);
  assert.ok(base.issues.length > 0 && done.issues.length > 0, "both samples carry warnings");
  const { page } = await open(base, { after: (d) => ([w.A, w.X, w.Y].every((r) => d.answers?.[String(r.row)]) && d.answers?.["3"] && d.answers?.["7"] ? done : null) });
  assert.equal(await left(page), `Осталось ответить: ${base.counts.students_pending}`);
  assert.equal(await page.locator('[data-testid="import-warnings-folded"]').count(), 1);
  assert.equal(await page.locator('[data-testid="import-warnings"]').count(), 0);
  await pick(card(page, w.A.row), NEW); await settle(page);
  await pick(card(page, 3), NEW); await settle(page);
  await pick(card(page, 7), NEW); await settle(page);
  await pickShort(shortRow(page, w.X.row), "Не добавлять"); await settle(page);
  assert.equal(await page.locator('[data-testid="import-warnings-folded"]').count(), 1, "one row still waits");
  await pickShort(shortRow(page, w.Y.row), "Не добавлять"); await settle(page);
  assert.equal(await left(page), null);
  assert.equal(await page.locator('[data-testid="import-warnings-folded"]').count(), 0);
  assert.equal(await page.locator('[data-testid="import-warnings"]').count(), 1, "nothing waits: the notice is open");
  const s5 = await open(S5());
  assert.equal(await s5.page.locator('[data-testid="import-warnings-folded"]').count(), 0);
  assert.equal(await s5.page.locator('[data-testid="import-warnings"]').count(), 1);
});
