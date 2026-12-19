// S-Z (MONEY_ISSUED_SCREENS_SPEC «S-Z»): the words of the import screen after the critic's last pass.
//  1. the plate of the server «подтвердите ещё раз» next to the main button «Закрыть»: when `closeIsTheWay` the screen says its own words (nothing is left to add), the rows it touched are named as before;
//  4. ten equal warnings «Много N: у группы нет цены — …» -> ONE line with the names folded in a Disclosure;
//  5. «Проверьте совпадения» over the first question group is gone (the dialog is titled, the group is bold), the area keeps its name for the reader.
// The REAL ImportModal in a real DOM; the server is played from the REAL samples (the stand writes no words of its own).  Frames: SZ_SHOTS=<folder> (name: case-width).
const assert = require("node:assert/strict");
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
