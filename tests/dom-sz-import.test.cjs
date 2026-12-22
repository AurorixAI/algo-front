// S-Z (MONEY_ISSUED_SCREENS_SPEC «S-Z»): the words of the import screen after the critic's last pass.
//  1. the plate of the server «подтвердите ещё раз» next to the main button «Закрыть»: when `closeIsTheWay` the screen says its own words (nothing is left to add), the rows it touched are named as before;
//  4. ten equal warnings «Много N: у группы нет цены — …» -> ONE line with the names folded in a Disclosure;
//  5. «Проверьте совпадения» over the first question group is gone (the dialog is titled, the group is bold), the area keeps its name for the reader.
// The REAL ImportModal in a real DOM; the server is played from the REAL samples (the stand writes no words of its own).  Frames: SZ_SHOTS=<folder> (name: case-width).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const Q = require("./helpers/import-matches-fake.cjs");
const { plain: text } = require("./helpers/server-words.cjs");

const ctx = setup(test);
const SHOTS = process.env.SZ_SHOTS || "";
const BUSY = '[aria-busy="true"]';
const COMMIT = "Подтвердить импорт";
const CHANGED_CLOSE = "Данные в центре изменились, пока вы отвечали. Добавлять больше нечего.";
const NEW = /^Новый ученик/;
const dialog = (page) => page.locator('[role="dialog"]');
const settle = (page) => page.waitForSelector(BUSY, { state: "detached", timeout: 8000 });
const cardOf = (page, n) => page.locator(`[data-testid="import-match"][data-row="${n}"]`);
const shot = async (page, name, width) => { if (SHOTS) { require("node:fs").mkdirSync(SHOTS, { recursive: true }); await page.mouse.move(0, 0); await page.waitForTimeout(450); await dialog(page).screenshot({ path: `${SHOTS}/${name}-${width}.png` }); } };
async function open(answer, { width = 1280 } = {}) {
  const run = await openPage(ctx.browser, "import.entry.tsx", answer, { width, height: width === 375 ? 5200 : 3600 });
  await run.page.evaluate(() => window.mount());
  await run.page.setInputFiles('input[type="file"]', { name: "import.xlsx", mimeType: "application/octet-stream", buffer: Buffer.from("x") });
  await run.page.getByRole("button", { name: "Далее" }).click();
  await run.page.waitForSelector('[data-testid="import-counters"], [data-testid="import-errors"]');
  return run;
}
const twoRows = () => {
  const out = Q.load("preview_s2_matches");
  out.review = out.review.filter((r) => r.row <= 3);
  out.situations = out.situations.filter((one) => one.key === "similar").map((one) => ({ ...one, count: 2 }));
  out.counts = { ...out.counts, students_total: 2, students_pending: 2, students_unchanged: 0, students_existing: 2, students_new: 0, students_enrolled: 0 };
  return out;
};

for (const width of [1280, 375]) {
  test(`(${width}) S-Z 1: the neighbour wrote the same rows - nothing is left to add, the main button is «Закрыть»: the plate says the screen's words, not «подтвердите ещё раз»`, async () => {
    const before = twoRows();
    const after = Q.load("preview_s10_after_write");
    after.plan_token = "c".repeat(64);
    let refused = false;
    const server = Q.server(before, { current: () => (refused ? after : before), after: (decisions) => (refused ? Q.exact(Q.reflect(after, decisions)) : null) });
    const { page } = await open(server, { width });
    await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
    await cardOf(page, 2).getByRole("radio", { name: NEW }).click(); await settle(page);
    refused = true;
    await page.getByRole("button", { name: COMMIT }).click();
    await page.waitForSelector('[data-testid="import-changed"]');
    await settle(page);
    const plate = text(await page.locator('[data-testid="import-changed"]').innerText());
    assert.equal(await page.getByRole("button", { name: COMMIT, exact: true }).count(), 0, "the main button is «Закрыть»: no «Подтвердить импорт»");
    assert.equal(plate.startsWith(CHANGED_CLOSE), true, `the plate speaks of the close: ${plate}`);
    assert.equal(/подтвердите ещё раз/i.test(plate), false, "no «подтвердите ещё раз» next to «Закрыть»");
    await shot(page, "4a-refused", width);
  });

  test(`(${width}) S-Z 1 (the pair): the refusal while there IS something to add - the words of the server stay`, async () => {
    const before = twoRows();
    const neighbour = Q.clone(before);
    neighbour.review.find((r) => r.row === 3).row_key = "the-neighbour-wrote-row-3";
    neighbour.plan_token = "b".repeat(64);
    let refused = false;
    const server = Q.server(before, { current: () => (refused ? neighbour : before), after: (decisions) => (refused ? Q.exact(Q.reflect(neighbour, decisions)) : null) });
    const { page } = await open(server, { width });
    await cardOf(page, 3).getByRole("radio", { name: NEW }).click(); await settle(page);
    await cardOf(page, 2).getByRole("radio", { name: NEW }).click(); await settle(page);
    refused = true;
    await page.getByRole("button", { name: COMMIT }).click();
    await page.waitForSelector('[data-testid="import-changed"]');
    await settle(page);
    const words = text(Q.load("commit_questions_changed").issues.find((i) => i.code === "QUESTIONS_CHANGED").message);
    assert.equal(text(await page.locator('[data-testid="import-changed"]').innerText()), `${words} Ответ в строке 3 снят — проверьте его.`);
  });
}

// ── S-Z 4: the same warning of many groups
const NO_PRICE_TAIL = "у группы нет цены — оплата не считается, пока цена не задана";
// the warning is the REAL one of the server (tests/fixtures/uz-c4/import_no_price.ru.json, written by tests/test_uz_c4_import_pg.py): the code, the group and the tail are its own fields; only the NAME of the group is ours
const REAL_NO_PRICE = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "uz-c4", "import_no_price.ru.json"), "utf8")).issues[0];
assert.ok(REAL_NO_PRICE.code === "GROUP_NO_PRICE" && REAL_NO_PRICE.group && REAL_NO_PRICE.tail_text === NO_PRICE_TAIL.replace("у группы нет цены — ", ""), "the real answer has the code, the group and the tail");
const noPrice = (name) => ({ ...REAL_NO_PRICE, group: name, message: `${name}: ${NO_PRICE_TAIL}` });
const withWarnings = (issues) => { const s = Q.load("preview_s1_repeat"); s.issues = issues; return s; };
const warningLines = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="import-warnings"] li')].filter((li) => !li.closest("details")).map((li) => { const own = li.cloneNode(true); own.querySelectorAll("details").forEach((d) => d.remove()); return own.textContent.replace(/\s+/g, " ").trim(); }));

for (const width of [1280, 375]) {
  test(`(${width}) S-Z 4: ten groups without a price are ONE line «У 10 групп нет цены — …» with the names folded (natural order 1, 2, 10); the long names wrap`, async () => {
    const order = [10, 2, 9, 1, 3, 8, 4, 7, 5, 6];
    const names = order.map((n) => `Много ${n}`);
    names[0] = "Очень длинное название группы подготовки к олимпиадам по математике и информатике Много 10";
    const { page } = await open(Q.server(withWarnings(names.map(noPrice))), { width });
    await page.waitForSelector('[data-testid="import-warnings"]');
    assert.deepEqual(await warningLines(page), ["У 10 групп нет цены — оплата не считается, пока цена не задана"], "one line, the words of the server's tail");
    const fold = page.locator('[data-testid="import-warnings"] details');
    assert.equal(await fold.count(), 1, "the names are folded in the common Disclosure");
    assert.equal(await fold.evaluate((el) => el.open), false, "closed by default");
    await shot(page, "3-before-write-folded", width);
    await fold.locator("summary").click();
    const listed = (await fold.locator("li").allInnerTexts()).map(text);
    assert.deepEqual(listed, ["Много 1", "Много 2", "Много 3", "Много 4", "Много 5", "Много 6", "Много 7", "Много 8", "Много 9", "Очень длинное название группы подготовки к олимпиадам по математике и информатике Много 10"], "natural order: 1, 2, ..., 9, then the long «… 10» by its name");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "no horizontal scroll");
    await shot(page, "3-before-write-open", width);
  });

  test(`(${width}) S-Z 4 (the pairs): one group - the line as it was; two groups - «У 2 групп»; 21 - «У 21 группы»; a name that cannot be read - the old line`, async () => {
    let run = await open(Q.server(withWarnings([noPrice("7-Б")])), { width });
    assert.deepEqual(await warningLines(run.page), [`7-Б: ${NO_PRICE_TAIL}`], "one group: as it is");
    assert.equal(await run.page.locator('[data-testid="import-warnings"] details').count(), 0);
    await run.page.close();
    run = await open(Q.server(withWarnings([noPrice("7-Б"), noPrice("8-В")])), { width });
    assert.deepEqual(await warningLines(run.page), ["У 2 групп нет цены — оплата не считается, пока цена не задана"]);
    await run.page.close();
    run = await open(Q.server(withWarnings(Array.from({ length: 21 }, (_, i) => noPrice(`Г${i + 1}`)))), { width });
    assert.deepEqual(await warningLines(run.page), ["У 21 группы нет цены — оплата не считается, пока цена не задана"]);
    await run.page.close();
    const odd = (({ group, tail_text, ...rest }) => ({ ...rest, message: "Цена группы не задана" }))(noPrice("x"));          // an answer WITHOUT the group and the tail fields: it stays as it came, the screen reads no name out of a sentence
    run = await open(Q.server(withWarnings([noPrice("7-Б"), odd, noPrice("8-В")])), { width });
    assert.deepEqual(await warningLines(run.page), ["У 2 групп нет цены — оплата не считается, пока цена не задана", "Цена группы не задана"], "the line whose name is not read stays as it came, nothing is invented; the two that are read are one");
    await run.page.close();
    run = await open(Q.server(withWarnings([odd, noPrice("7-Б")])), { width });
    assert.deepEqual(await warningLines(run.page), ["Цена группы не задана", `7-Б: ${NO_PRICE_TAIL}`], "one readable group and one that is not: both as they came");
  });
}

// ── S-Z 5: no «Проверьте совпадения» over the first group
for (const width of [1280, 375]) {
  test(`(${width}) S-Z 5: no visible «Проверьте совпадения» (the window is titled, the group is bold); the area keeps its name for the reader; the first group stands at the top of the area`, async () => {
    const { page } = await open(Q.server(Q.load("preview_s2_matches")), { width });
    await page.waitForSelector('[data-testid="import-group"]');
    const section = page.locator('[data-testid="import-matches"]');
    assert.equal(await section.locator("h4").count(), 0, "no heading line");
    assert.equal(text(await section.evaluate((el) => el.innerText)).includes("Проверьте совпадения"), false, "the words are not on the screen");
    assert.equal(await section.getAttribute("aria-label"), "Проверьте совпадения", "the reader still hears the name of the area");
    assert.equal(await section.getAttribute("aria-labelledby"), null);
    const gap = await page.evaluate(() => { const s = document.querySelector('[data-testid="import-matches"]'); const g = s.querySelector('[data-testid="import-group"]'); return g.getBoundingClientRect().top - s.getBoundingClientRect().top; });
    assert.ok(gap <= 1, `the first group is at the top of the area (gap ${gap}px, was a line of the heading)`);
    assert.equal(await page.getByRole("region", { name: "Проверьте совпадения" }).count(), 1, "the area is found by its name");
    await shot(page, "question-import", width);
  });
}
