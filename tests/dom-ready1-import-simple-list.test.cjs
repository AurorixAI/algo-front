// READY-1 ALGO-80 37.1-37.5 + 38.7: the simple list of the import window after the lead's acceptance - in a real DOM (the REAL ImportModal, the server played by the test from the samples of the server).
//  37.1 (41.3: the line stands NEXT TO the actions that still change something) after a mass answer ONE line «что сделано (слова сервера `result_text`) · Отменить»; back with «Отменить» or with any answer of the person; no `result_text` (an older sample) - «Применено: «подпись»»
//  37.2 the mass buttons in ONE row (one caption when `scope_text` is the same, a caption over each button when it differs; a long caption wraps without breaking the row)
//  37.3 a short row on a phone is ONE line (name and «группа → группа» left, the switch right), the switch goes under only for a long name (40+) or a note; 37.4 the long group stays folded after the answer
//  38.7 the optional `note` of a row under `file_line`, in both views (there is / there is none).  The samples of the server are NOT changed: `result_text`, `note` and the short `scope_text` are put into copies here.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");

const ctx = setup(test);
const SHOTS = process.env.R1_IMPORT_SHOTS || "";
const { plain: text } = require("./helpers/server-words.cjs");
const BUSY = '[aria-busy="true"]';
const RESULT = Q.WORDS.addAll(18, Q.shortList(18).before.review);   // the server's `result_text` of «Добавить всех 18» (the plural forms of import_review_texts.py)
const NOTE = "Это Иванов Иван — по строке 5 (уже в «Физике»). Если другой — измените строку 5";
const LONG_NAME = "Абдурахмонов-Мухаммедалиев Шахзодбек Нурмухаммадович";

async function open(base, { width = 1280, after } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", Q.server(base, { after }), { width, height: width === 375 ? 4200 : 3200 });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const box = (locator) => locator.evaluate((el) => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, r: r.right, b: r.bottom }; });
const shot = async (page, name, width) => { assert.doesNotMatch(text(await page.locator('[role="dialog"]').innerText()), Q.PLACEHOLDER_WORDS, `${name}-${width}: a raw template of the sample on the screen (39.3)`); if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(450); await page.locator('[role="dialog"]').screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } };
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
const list18 = (withResult) => {
  const list = Q.shortList(18);
  if (!withResult) for (const action of list.before.situations[0].actions) delete action.result_text;   // an older answer of the server: no `result_text`
  return list;
};

for (const width of [1280, 375]) {
  for (const withResult of [true, false]) {
    if (!withResult && width === 375) continue;   // the spare words are checked once
    test(`(${width}) 41.3 «Добавить всех 18»: ONE line ${withResult ? "with the words of the server (`result_text`)" : "«Применено: «подпись»» (no `result_text` in an older sample)"} and «Отменить» stands NEXT TO the action that still changes something; «Добавить всех 18» (already in the answers) is gone and comes back with «Отменить»`, async () => {
      const list = list18(withResult);
      const addAll = list.before.situations[0].actions[1];
      const { page } = await open(list.before, { width, after: list.after });
      const group = page.locator('[data-testid="import-group"]');
      const applied = page.locator('[data-testid="import-applied"]');
      assert.equal(await applied.count(), 0);
      await group.getByRole("button", { name: addAll.label }).click(); await settle(page);
      // 41.3: the line stands next to the actions, not instead of them: «Не добавлять никого» still changes the answers (18 x «Добавить» -> «Не добавлять»), «Добавить всех 18» is already what the rows say
      assert.deepEqual((await group.locator('[data-testid="import-actions"] button').allInnerTexts()).map(text), [list.before.situations[0].actions[0].label]);
      assert.equal(await group.getByRole("button", { name: new RegExp(`^${addAll.label}( — |$)`) }).count(), 0, "the action already in the answers is not shown");   // (the name of «Отменить — Применено: «…»» holds the label too)
      assert.equal(text(await applied.innerText()), text(`${withResult ? RESULT : `Применено: «${addAll.label}»`} Отменить`));
      // ONE line: the words on the left, «Отменить» on the right and in the middle of the line, no empty room under or over
      const [line, words, undo] = [await box(applied), await box(applied.locator("span")), await box(applied.getByRole("button", { name: "Отменить" }))];
      assert.ok(undo.x >= words.r - 1, "«Отменить» is to the right of the words, not under them");
      assert.ok(Math.abs((undo.y + undo.h / 2) - (line.y + line.h / 2)) <= 2, "«Отменить» is in the middle of the line");
      assert.ok(line.h <= (width === 375 ? 100 : 60), `the line is ${line.h} px`);   // 48.2: two lines of words and 8 px over and under them
      const actionsBox = await box(group.locator('[data-testid="import-actions"]'));
      assert.ok(actionsBox.y >= line.b - 1, "the actions stand under the line of the result");
      await whole(page); await shot(page, withResult ? "r1-applied" : "r1-applied-old", width);
      await applied.getByRole("button", { name: "Отменить" }).click(); await settle(page);
      assert.equal(await applied.count(), 0);
      assert.equal(await group.locator('[data-testid="import-actions"] button').count(), 2, "«Отменить» brings the action back");
      // any answer of the person by hand: the line goes, the buttons are back
      await group.getByRole("button", { name: addAll.label }).click(); await settle(page);
      await page.locator('[data-testid="import-short"][data-row="21"]').getByRole("radio", { name: new RegExp(`^${list.before.review[0].second.options[1].label}( — |$)`) }).click(); await settle(page);
      assert.equal(await applied.count(), 0, "the line goes at the answer of the person");
      // every row is answered now, so the server's list is checked and folded to «Совпадения проверены»; opened with «Изменить» the group shows its buttons again
      await page.locator('[data-testid="import-matches-checked"]').getByRole("button", { name: "Изменить" }).click();
      assert.equal(await group.locator('[data-testid="import-actions"] button').count(), 2, "the buttons are back");
      assert.equal(await applied.count(), 0);
    });
  }

  test(`(${width}) 37.2 / 45.1 / 46.3 the actions with the SAME \`scope_text\` stand under ONE caption in ONE row, a different caption is a row of its own; a button is as wide as its words, no word of it breaks on 1280, a lone button is not stretched; a row wraps on a phone only`, async () => {
    const list = list18(false);
    const { page } = await open(list.before, { width, after: list.after });
    const rows = page.locator('[data-testid="import-actions"] [data-testid="import-actions-row"]');
    assert.equal(await rows.count(), 1, "the same caption: one row");
    const same = page.locator('[data-testid="import-actions"]');
    assert.equal(await same.locator("p").count(), 1, "one caption");
    const [a, b] = [await box(same.locator("button").nth(0)), await box(same.locator("button").nth(1))];
    if (width === 1280) assert.ok(Math.abs(a.y - b.y) <= 1, `one row ${a.y} / ${b.y}`);
    for (const one of [a, b]) assert.ok(one.h <= 50, `no word of a button breaks: ${one.h} px`);
    assert.ok(a.w <= 240 && b.w <= 240, `a button is as wide as its words, not a half of the window (${a.w} / ${b.w})`);
    await whole(page);
    await page.close();

    const base = Q.wide();   // 39.4: the buttons stand only over a map of 3 rows and more
    const group = base.situations.find((one) => one.key === "similar");
    assert.notEqual(group.actions[0].scope_text, group.actions[1].scope_text, "the captions differ");
    for (const long of [false, true]) {
      const sample = Q.clone(base);
      const actions = sample.situations.find((one) => one.key === "similar").actions;
      if (long) actions[0].scope_text = "Для одной из трёх строк — только у тех, у кого есть один подходящий вариант в центре (у остальных несколько):";
      const run = await open(sample, { width });
      const lines = run.page.locator('[data-situation="similar"] [data-testid="import-actions-row"]');
      assert.equal(await lines.count(), actions.length, "a row of its own for each caption");
      const boxes = [];
      for (let i = 0; i < actions.length; i += 1) {
        const caption = await box(lines.nth(i).locator("p")); const button = await box(lines.nth(i).locator("button"));
        assert.equal(text(await lines.nth(i).locator("p").innerText()), actions[i].scope_text);
        if (width === 1280) {
          assert.ok(button.x >= caption.x + Math.min(caption.w, 40), "the caption is left of its button");
          assert.ok(Math.abs((button.y + button.h / 2) - (caption.y + caption.h / 2)) <= caption.h, "the caption and the button stand on one line");
          assert.ok(button.h <= 50, `no word of the button breaks (${button.h} px)`);
        } else {
          assert.ok(caption.b <= button.y + 1, "the caption is over its button");
          assert.ok(Math.abs(caption.x - button.x) <= 2, "the caption stands over its button");
        }
        assert.ok(button.w <= 240, `a lone button is not stretched (${button.w} px)`);
        boxes.push(button);
      }
      if (width === 1280) assert.ok(Math.abs(boxes[0].x - boxes[1].x) <= 1, `the buttons start on one edge ${boxes[0].x} / ${boxes[1].x}`);
      await whole(run.page); await shot(run.page, long ? "r2-captions-long" : "r2-captions", width);
      await run.page.close();
    }
  });

  test(`(${width}) 37.3 a short row is ONE line (the name and «группа → группа» left, the switch right); under the name only for a long name (40+) or a note; 37.4 the group stays folded before and after the answer`, async () => {
    const list = list18(true);
    list.before.review[1].full_name = LONG_NAME;
    list.before.review[2].note = NOTE;
    const { page } = await open(list.before, { width, after: list.after });
    const group = page.locator('[data-testid="import-group"]');
    const row = (n) => page.locator(`[data-testid="import-short"][data-row="${n}"]`);
    await shot(page, "r3-short-rows", width);
    const measureRow = async (n) => ({ line: await box(row(n)), name: await box(row(n).locator("p").first()), file: await box(row(n).locator("p").nth(1)), toggle: await box(row(n).locator('[role="radiogroup"]')) });
    const usual = await measureRow(21);
    console.log(`# row height (${width}, usual name): ${Math.round(usual.line.h)} px`);
    assert.ok(usual.toggle.x >= Math.max(usual.name.r, usual.file.r) - 1 || width === 1280 && usual.toggle.x >= usual.file.r - 1, "the switch is right of the name");
    assert.ok(usual.toggle.y >= usual.line.y - 1 && usual.toggle.b <= usual.line.b + 1 && usual.toggle.y < usual.file.b, "the switch is on the line of the name, not under it");
    if (width === 375) assert.ok(usual.line.h <= 66, `a short row on a phone is ${usual.line.h} px (was about 100)`);
    else assert.ok(usual.line.h <= 62, `a short row is ${usual.line.h} px`);
    assert.ok(usual.toggle.r <= usual.line.r - 8, `the switch stays inside the row with its margin (${Math.round(usual.toggle.r)} / ${Math.round(usual.line.r)})`);
    const long = await measureRow(22);
    if (width === 375) assert.ok(long.toggle.y >= long.file.b - 1, "a long name: the switch goes under it");
    else assert.ok(long.toggle.x >= long.name.r - 1 && long.toggle.y < long.file.b, "1280: the switch stays on the right even for a long name");
    const noted = await measureRow(23);
    assert.equal(text(await row(23).locator('[data-testid="import-note"]').innerText()), NOTE, "the note of the server under the line of the file");
    assert.equal(await row(21).locator('[data-testid="import-note"]').count(), 0, "a row without a note has none");
    const note = await box(row(23).locator('[data-testid="import-note"]'));
    assert.ok(note.y >= noted.file.b - 1 && Math.abs(note.x - noted.file.x) <= 1, "the note is under the file line");
    assert.equal(await row(23).locator('[data-testid="import-note"]').evaluate((el) => getComputedStyle(el).fontSize), "12px", "small secondary text");
    if (width === 375) assert.ok(noted.toggle.y >= note.b - 1, "with a note the switch goes under the text");
    await whole(page);
    // 37.4
    assert.equal(await group.locator('[data-testid="import-short"]').count(), 6);
    assert.equal(text(await group.locator('[data-testid="import-more"]').innerText()), "Ещё 12");
    await group.getByRole("button", { name: list.before.situations[0].actions[1].label }).click(); await settle(page);
    assert.equal(await group.locator('[data-testid="import-short"]').count(), 6, "folded after «Добавить всех»");
    assert.equal(text(await group.locator('[data-testid="import-more"]').innerText()), "Ещё 12");
    await page.getByRole("button", { name: "Отменить" }).click(); await settle(page);
    assert.equal(await group.locator('[data-testid="import-short"]').count(), 6, "folded after «Отменить»");
  });

  test(`(${width}) 38.7 the \`note\` of a card under «В файле» (there is / there is none); the long label «Тот же, что строка N — сейчас: …» wraps inside the card`, async () => {
    const base = Q.load("preview_s2_matches");
    const sample = Q.clone(base);
    const w = sample.review.find((x) => x.situation === "similar" && x.options.length === 2);
    const other = sample.review.find((x) => x.situation === "similar" && x.options.length === 3);
    w.note = NOTE;
    const twin = sample.review.find((x) => x.situation === "similar_row");
    const longLabel = "Тот же, что строка 5 — сейчас: Иванов Иван, Физика 9, вечерняя группа по субботам";
    twin.options[0].label = longLabel;
    const { page } = await open(sample, { width });
    const card = (r) => page.locator(`[data-testid="import-match"][data-row="${r.row}"]`);
    assert.equal(text(await card(w).locator('[data-testid="import-note"]').innerText()), NOTE);
    assert.equal(await card(other).locator('[data-testid="import-note"]').count(), 0, "a card without a note has none");
    // 39.6: the note is a muted line of its own under ALL the lines of the data (not a continuation of «В файле» in the middle of «В файле» and «В центре»), on the left edge of the card's text
    assert.equal(await card(w).locator('dl [data-testid="import-note"]').count(), 0, "the note is not a line of the comparison list");
    const [data, nb, name] = [await box(card(w).locator("dl")), await box(card(w).locator('[data-testid="import-note"]')), await box(card(w).locator("h5"))];
    assert.ok(nb.y >= data.b - 1, "the note is under every line of the data");
    assert.ok(Math.abs(nb.x - name.x) <= 1, "and on the left edge of the card's text");
    assert.equal(await card(w).locator('[data-testid="import-note"]').evaluate((el) => getComputedStyle(el).fontSize), "12px");
    const label = card(twin).locator("label").filter({ hasText: "Тот же, что строка 5" }).first();
    const [cardBox, labelBox] = [await box(card(twin)), await box(label)];
    assert.ok(labelBox.r <= cardBox.r + 1 && labelBox.x >= cardBox.x - 1, "the long label stays inside its card");
    assert.ok(labelBox.h > 44, `the label wraps onto lines (${Math.round(labelBox.h)} px)`);
    await whole(page); await shot(page, "r4-note", width);
  });
}
