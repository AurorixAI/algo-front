// MONEY-ISSUED S-Y, the rests of the import window (SPEC 70.2.5, 71.1, 73 «Экран», 56.5): the question with two spellings (the situation `similar_spelling`, «Для 2 из 3»), «Пропущено: N», a file that cannot be read changes nothing,
// the fuse is told from the pool by the FIELD `nothing_written`.  The REAL ImportModal; the server is played by the test from the SAMPLES of the server `ef213521` (tests/fixtures/logB/c3v_preview_s11_similar_spelling.json).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");
const { plain: text } = require("./helpers/server-words.cjs");

const ctx = setup(test);
const SHOTS = process.env.SY_IMPORT_SHOTS || "";
test.before(() => { if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
const dialog = (page) => page.locator('[role="dialog"]');
const body = async (page) => text(await dialog(page).innerText());
const previews = (calls) => calls.filter((c) => c.path === "/auth/org/import/preview");
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(400); await dialog(page).first().screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) }); } };
const S11 = () => Q.load("preview_s11_similar_spelling");
async function open(base, { width = 1280, answer } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer || Q.server(base, {}), { width, height: width === 375 ? 4200 : 3200 });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const LONG_FILE = "Abdurakhmanova-Nurmatova Maftuna Shukhratovna";
const LONG_CENTRE = "Абдурахманова-Нурматова Мафтуна Шухратовна";

/** The sample s11 of the server has 2 rows of 3 for «Это они»; the rule 39.4 (a button stands over a map of 3 rows and more) keeps it off, so the frame of the question is made from the sample with ONE more row of the same kind: «Для 3 из 4» (the words are the server's pattern). */
const FOUR = () => {
  const base = S11();
  const extra = JSON.parse(JSON.stringify(base.review[2]));
  Object.assign(extra, { row: 5, row_key: "c3d4e5f60718293a4b5c", full_name: "Saidov Jasur", similar: [{ label: "В центре", text: "Саидов Жасур · 7‑Б · телефон не указан · 9 класс · добавлен 01.09.2026" }] });
  extra.options[0].key = "student:aaaaaaaa-0000-5000-8000-000000000005";
  base.review.push(extra);
  const one = base.situations[0];
  one.count = 4;
  const same = one.actions[0], fresh = one.actions[1];
  same.answers["5"] = { key: extra.row_key, second_group: null, who: extra.options[0].key };
  same.scope_text = "Для 3 из 4:"; same.result_text = "Это ученики центра (3) — новые карточки не создаём";
  fresh.answers["5"] = { key: extra.row_key, second_group: null, who: "new" };
  fresh.scope_text = "Для всех 4:"; fresh.result_text = "Добавим 4 новых учеников";
  base.counts = { ...base.counts, students_total: 4, students_pending: 4 };
  return base;
};

for (const width of [1280, 375]) {
  test(`70.2.5 (${width}) вопрос с двумя написаниями: ситуация similar_spelling — заголовок сервера, «в файле / в центре» два написания, подпись «Для 3 из 4» и «Для всех 4»; длинное имя`, async () => {
    const base = FOUR();
    base.review[0].full_name = LONG_FILE;
    base.review[0].similar = [{ label: "В центре", text: `${LONG_CENTRE} · 7‑Б · телефон не указан · 7 класс · добавлен 01.09.2026` }];
    const { page, calls } = await open(base, { width });
    const t = await body(page);
    assert.match(t, /Похожий ученик есть, имя написано иначе/, "the title of the situation is the server's");
    assert.match(t, /Для 3 из 4:/, "the caption of the button that fits three of four rows");
    assert.match(t, /Для всех 4:/);
    assert.ok(t.includes(LONG_FILE) && t.includes(LONG_CENTRE), "both spellings of the long name");
    assert.match(text(await page.locator('[data-testid="import-match"][data-row="3"]').innerText()), /Karimov Dilshod Rustam o'g'li[\s\S]*Каримов Дилшод/, "the file's spelling and the centre's side by side");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no sideways scroll");
    await shot(page, "s11-similar-spelling", width);
    await page.getByRole("button", { name: /Это они/ }).click();
    await page.waitForTimeout(700);
    const decisions = Q.decisionsOf(previews(calls).at(-1));
    assert.deepEqual(Object.keys(decisions.answers ?? decisions).sort(), ["2", "3", "5"], "the button of «Для 3 из 4» answers its three rows; the fourth is not touched");
    await page.close();
  });
}

test("70.2.5 the sample s11 of the server as it is (2 rows of 3): the rule 39.4 keeps the button of two rows off - the question is answered row by row", async () => {
  const { page } = await open(S11());
  assert.equal(await page.locator('[data-testid="import-actions"]').getByRole("button", { name: /Это они/ }).count(), 0);
  assert.equal(await page.locator('[data-testid="import-match"]').count(), 3);
  await page.close();
});

test("71.1 «Больше добавлять нечего. Пропущено: N — причины ниже»; в итоге «Пропущено», не «Не добавлено»", async () => {
  const words = require("./helpers/money1-env.cjs") && require("../src/lib/import-report");
  assert.equal(words.notAddedWords(5), "Больше добавлять нечего. Пропущено: 5 — причины ниже");
  assert.deepEqual(words.importOutcome({ added: 2, unchanged: 0, skipped: 5, failed: 0, total: 7, openings: 0 }).sub, "Пропущено: 5");
  assert.doesNotMatch(JSON.stringify(words.importOutcome({ added: 0, unchanged: 0, skipped: 3, failed: 1, total: 3, openings: 0 })), /Не добавлено/);
});

// 56.5: the fuse is told from the pool by the FIELD of the body, not by the sentence
const LOST_CHECKED = "Связь прервалась во время записи. Файл проверен заново — ниже то, что ещё не записано.";
const commitButton = (page) => page.getByRole("button", { name: "Подтвердить импорт" });
const order = (calls) => calls.filter((c) => /import\/(commit|preview)$/.test(c.path)).map((c) => c.path.split("/").pop());
test("56.5 K: the SAME sentence of the fuse WITHOUT the field `nothing_written` is not «nothing written»: the file is looked at again as after a cut line; the same field with another sentence IS", async () => {
  const noField = { ...Q.FUSE_BUSY, json: { detail: Q.FUSE_BUSY.json.detail, code: "server_busy" } };
  const stand = Q.writeStand(Q.load("preview_s5_answered"), undefined, { commit: (st) => (st.commits === 1 ? noField : null) });
  const { page, calls } = await open(null, { answer: stand.answer });
  await commitButton(page).click();
  await page.waitForFunction((words) => document.querySelector('[data-testid="import-commit-lost"]')?.textContent.trim() === words, LOST_CHECKED);
  assert.deepEqual(order(calls), ["preview", "commit", "preview"]);
  assert.equal(await page.locator('[data-testid="import-commit-overload"]').count(), 0);
  await page.close();
  const otherWords = { ...Q.FUSE_BUSY, json: { ...Q.FUSE_BUSY.json, detail: "Занято. Подождите немного" } };
  const stand2 = Q.writeStand(Q.load("preview_s5_answered"), undefined, { commit: (st) => (st.commits === 1 ? otherWords : null) });
  const second = await open(null, { answer: stand2.answer });
  await commitButton(second.page).click();
  await second.page.locator('[data-testid="import-commit-overload"]').waitFor();
  assert.deepEqual(order(second.calls), ["preview", "commit"], "nothing was written: no second look at the file");
  await second.page.close();
});

// 73 (screen): a choice of a file that cannot be read changes NOTHING - the file chosen before stays and the answers stay, only the error is said
test("73 L: a second file that cannot be read - the first file and its answers stay, the window says only «Не удалось прочитать файл. Выберите его ещё раз»", async () => {
  const { page } = await open(Q.load("preview_s2_matches"));
  await page.locator('[data-testid="import-match"]').first().getByRole("radio").nth(1).click().catch(() => undefined);
  await page.getByRole("button", { name: "Назад" }).click();
  await page.waitForSelector('input[type="file"]', { state: "attached" });
  const nameBefore = text(await dialog(page).innerText()).match(/import\.xlsx/);
  assert.ok(nameBefore, "the first file is named");
  await page.evaluate(() => { Blob.prototype.arrayBuffer = () => Promise.reject(new DOMException("changed", "NotReadableError")); });
  await page.setInputFiles('input[type="file"]', { name: "second.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("y") });
  await page.locator('[role="alert"]').waitFor();
  assert.equal(text(await page.locator('[role="alert"]').innerText()), "Не удалось прочитать файл. Выберите его ещё раз");
  const t = text(await dialog(page).innerText());
  assert.match(t, /import\.xlsx/, "the file chosen before is still chosen");
  assert.doesNotMatch(t, /second\.xlsx/);
  assert.equal(await page.getByRole("button", { name: "Далее" }).isDisabled(), false, "the first file can be sent");
  await page.close();
});

// S-Z2: the lines about a WRITE («Сервер занят — ничего не записано», «Связь прервалась… ниже то, что ещё не записано») do not stand next to the main button «Закрыть» - there will be no write.
// After the failure the person answers every row «Не добавлять»: nothing to add, the button is «Закрыть», the line is gone; «Добавить» again - the button is «Подтвердить импорт» and the line is back.
for (const width of [1280, 375]) {
  for (const [kind, testId, failure] of [
    ["overload", "import-commit-overload", Q.FUSE_BUSY],
    ["lost-checked", "import-commit-lost", { ...Q.FUSE_BUSY, json: { detail: Q.FUSE_BUSY.json.detail, code: "server_busy" } }],
  ]) {
    test(`S-Z2 (${width}) ${kind}: after the failure every row «Не добавлять» - «Закрыть» and no line about the write; «Добавить» again - the line is back with «Подтвердить импорт»`, async () => {
      const list = Q.shortList(4);
      let fails = 1;
      const answer = Q.server(list.before, { after: list.after, commit: () => (fails-- > 0 ? failure : null) });
      const { page } = await open(null, { width, answer });
      const rowOf = (n) => page.locator(`[data-testid="import-short"][data-row="${n}"]`);
      for (const row of list.before.review) await rowOf(row.row).getByRole("radio", { name: /^Добавить — / }).click();
      await commitButton(page).waitFor();
      await page.waitForTimeout(500);
      await commitButton(page).click();
      await page.locator(`[data-testid="${testId}"]`).waitFor();
      const closeBtn = page.getByRole("button", { name: "Закрыть", exact: true }).filter({ hasText: "Закрыть" });
      const reopen = async () => { const edit = page.getByRole("button", { name: "Изменить", exact: true }); if (await edit.count()) await edit.click(); };
      await reopen();
      for (const row of list.before.review) await rowOf(row.row).getByRole("radio", { name: /^Не добавлять — / }).click();
      await closeBtn.waitFor();
      assert.equal(await commitButton(page).count(), 0, "nothing to add: no «Подтвердить импорт»");
      assert.equal(await page.locator(`[data-testid="${testId}"]`).count(), 0, "the line about a write that will not be made is gone");
      await reopen();
      for (const row of list.before.review) await rowOf(row.row).getByRole("radio", { name: /^Добавить — / }).click();
      await commitButton(page).waitFor();
      await page.locator(`[data-testid="${testId}"]`).waitFor({ timeout: 5000 });
      assert.equal(await closeBtn.count(), 0);
      await page.close();
    });
  }
}
