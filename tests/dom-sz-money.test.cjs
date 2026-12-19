// S-Z (MONEY_ISSUED_SCREENS_SPEC «S-Z»), the money windows: 3 - ONE look of the block «Появится долг» (the debt in bold, the cause under it with a capital letter, the words of the server);
// The REAL components in a real browser, the server played by the test.  Frames: SZ_SHOTS=<folder> (name: case-width).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { setup, plain } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const S = require("./helpers/sy-fixtures.cjs");
const { shownTitle } = require("./helpers/issued-title.cjs");
const { WORLD_DAY } = require("./helpers/lesson-rules-answers.cjs");

require("./helpers/money1-env.cjs");
const ctx = setup(test);
const SHOTS = process.env.SZ_SHOTS || "";
const WIDTHS = [1280, 375];
const shot = async (page, name, width, selector = '[data-testid="issued-debt"]') => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.mouse.move(0, 0);
  await page.waitForTimeout(450);
  await page.locator(selector).first().screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) });
};
async function block(props, width = 1280) {
  const run = await openPage(ctx.browser, "ledger-freeze.entry.tsx", () => null, { width, height: width === 375 ? 812 : 900, today: WORLD_DAY });
  await run.page.evaluate(([p]) => window.mount("issuedBlock", { role: "owner", org_role: "owner" }, p), [props]);
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  return run;
}
const weight = (page, selector) => page.locator(selector).evaluate((el) => Number(getComputedStyle(el).fontWeight));

// ═══════════════════════════════════════════════ 3: one look of the block
for (const width of WIDTHS) {
  test(`S-Z 3 (${width}): «Появится долг N сум» in bold, the rest of the sentence of the server under it as a plain line with a capital letter; the words are not changed; the name of the block is the whole title`, async () => {
    const one = S.ONE(62000, "Каримов Азиз", { now: 0, later: 62000, laterFrom: "2026-12-22" });
    const { page } = await block({ block: one, studentKnown: true }, width);
    assert.equal(plain(await page.textContent('[data-testid="issued-debt-title"]')), plain(`Появится долг ${S.sum(62000)}`), "bold: up to the first «: »");
    assert.ok((await weight(page, '[data-testid="issued-debt-title"]')) >= 600, "the head is bold");
    const rest = plain(await page.textContent('[data-testid="issued-debt-title-rest"]'));
    assert.equal(rest.charAt(0), rest.charAt(0).toUpperCase(), "the rest starts with a capital");
    assert.match(rest, /^Деньги уже возвращены \(возврат 12\.11\)\. Сейчас — 0 сум, с 22\.12, когда кончится пауза, — 62 000 сум$/, "the words of the server, nothing added or lost");
    assert.ok((await weight(page, '[data-testid="issued-debt-title-rest"]')) < 600, "the rest is a plain line");
    assert.equal(await shownTitle(page), plain(one.title), "put back, it is the sentence of the server word for word");
    assert.equal(plain(await page.getAttribute('[data-testid="issued-debt"]', "aria-label")), plain(one.title), "the reader hears the full title");
    await shot(page, "3-title-split", width);
  });

  test(`S-Z 3 (${width}) (the pair): a title without «: » is shown whole in bold, no second line; several students: the head names the number of them`, async () => {
    const whole = S.ONE(40000, "Каримов Азиз", { title: `Появится долг ${S.sum(40000)}` });
    const run = await block({ block: { ...whole, title: `Появится долг ${S.sum(40000)}` }, studentKnown: true }, width);
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), plain(`Появится долг ${S.sum(40000)}`));
    assert.equal(await run.page.locator('[data-testid="issued-debt-title-rest"]').count(), 0, "nothing to split: no second line");
    await run.page.close();
    const many = S.block({ rows: [{ name: "Каримов Азиз", debt: 100000 }, { name: "Рахимов Санжар", debt: 50000 }] });
    const two = await block({ block: many }, width);
    assert.match(plain(await two.page.textContent('[data-testid="issued-debt-title"]')), /^Появится долг 150 000 сум у 2 учеников$/);
    assert.match(plain(await two.page.textContent('[data-testid="issued-debt-title-rest"]')), /^Деньги уже возвращены \(возврат 12\.11\)$/);
  });
}
