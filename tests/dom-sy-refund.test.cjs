// MONEY-ISSUED S-Y5 (decision of the owner 15.12, `ALGO78_IMPORT_SPEC` 67.4): the window «Вернуть деньги» of a student on a pause says the account in THREE LINES of the numbers of the server (account, kept, kept_lessons, kept_from,
// kept_to, refundable); five kinds: the usual, zero, no schedule, an advance for the next month, outside a pause.  Real component, real browser; frames SY_SHOTS.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { setup, plain, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
require("./helpers/money1-env.cjs");
const ctx = setup(test);
const SHOTS = process.env.SY_SHOTS || "";
test.before(() => { if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
const NB = "\u00a0";
const sum = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, NB) + NB + "сум";
const shot = async (page, name, width) => { if (SHOTS) { await page.mouse.move(0, 0); await page.waitForTimeout(350); await page.locator('[role="dialog"]').first().screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) }); } };
const ROW = { account: 444000, advance: 444000, refundable: 177000, kept: 267000, kept_lessons: 3, kept_from: "2026-11-23", kept_to: "2026-11-30" };
// ALGO-95: «Вернуть деньги» asks whether the start of the lessons of the group is known; here it is not asked about
const NO_START = { date: null, lineText: null, setText: null, confirmed: null, canEdit: false, question: null };
async function openRefund(row, width, props = {}) {
  const run = await openPage(ctx.browser, "money2.entry.tsx", (request) => (/\/lessons-start$/.test(request.path) ? { json: NO_START } : null), { width, height: width === 375 ? 812 : 900 });
  await run.page.evaluate(([u, p]) => window.mount("refund", u, p), [OWNER, { row, ...props }]);
  await run.page.waitForSelector('[data-testid="refund-refundable"]');
  return run;
}
const lines = async (page) => (await page.locator('[data-testid="refund-kept"] p').allTextContents()).map((text) => plain(text).replace(/\u2060/g, "")); // S-Y2: the word joiners hold the dates to their dash; the words are the same

for (const width of [1280, 375]) {
  test(`Y5 (${width}) обычный: «На счёте 444 000» / «Останется на 3 урока после паузы, 23.11–30.11 — 267 000. Ученик на них ещё придёт.» / «Можно вернуть — 177 000» (жирно = предел поля); прежней строки над полем нет`, async () => {
    const { page } = await openRefund(ROW, width);
    assert.deepEqual(await lines(page), [
      `На счёте ученика — ${sum(444000)}`,
      `Останется на 3 урока после паузы, 23.11–30.11 — ${sum(267000)}. Ученик на них ещё придёт.`,
      `Можно вернуть — ${sum(177000)}`,
    ].map(plain));
    assert.equal(await page.locator('[data-testid="refund-refundable"]').evaluate((el) => Number(getComputedStyle(el).fontWeight) >= 600), true, "the last sum is bold");
    assert.doesNotMatch(plain(await page.locator('[role="dialog"]').innerText()), /Можно вернуть:/, "no second line above the field");
    assert.equal(plain(await page.inputValue("#refund-amount")), "177 000", "the sum of the line is the limit and the start of the field");
    assert.equal(await page.locator('[data-testid="refund-words"]').count(), 0);
    await shot(page, "y5-refund-usual", width);
    await page.close();
  });

  test(`Y5 (${width}) ноль: «Можно вернуть — 0 сум. Если ученик уйдёт из группы, вернётся вся сумма.», поля и кнопки возврата нет`, async () => {
    const { page } = await openRefund({ ...ROW, refundable: 0, kept: 444000, kept_lessons: 5, kept_from: "2026-11-16" }, width);
    const got = await lines(page);
    assert.equal(got[1], plain(`Останется на 5 уроков после паузы, 16.11–30.11 — ${sum(444000)}. Ученик на них ещё придёт.`));
    assert.equal(got[2], plain(`Можно вернуть — ${sum(0)}. Если ученик уйдёт из группы, вернётся вся сумма.`));
    assert.equal(await page.locator("#refund-amount, #refund-reason").count(), 0, "no fields");
    assert.equal(await page.locator('[data-testid="refund-submit"]').count(), 0, "no button of the refund");
    assert.ok(await page.getByRole("button", { name: /Отмена|Закрыть/ }).count() > 0, "the way out stays");
    await shot(page, "y5-refund-zero", width);
    await page.close();
  });

  test(`Y5 (${width}) без расписания (kept_lessons null): «Останется на период с 21.11 — 267 000 сум.»; с уроками тот же ответ даёт «на N уроков» — экран ветвится по полю`, async () => {
    const none = await openRefund({ ...ROW, kept_lessons: null, kept_from: "2026-11-21", kept_to: null }, width);
    assert.equal((await lines(none.page))[1], plain(`Останется на период с 21.11 — ${sum(267000)}.`));
    await shot(none.page, "y5-refund-no-schedule", width);
    await none.page.close();
    const counted = await openRefund({ ...ROW, kept_lessons: 4, kept_from: "2026-11-21", kept_to: "2026-11-30" }, width);
    assert.equal((await lines(counted.page))[1], plain(`Останется на 4 урока после паузы, 21.11–30.11 — ${sum(267000)}. Ученик на них ещё придёт.`), "a personal period that the server starts to count: the same window, no change");
    await counted.page.close();
  });

  test(`Y5 (${width}) аванс за следующий месяц (444 000 + 800 000): остаётся 267 000, вернуть 977 000 — числа сервера в тех же трёх строках`, async () => {
    const { page } = await openRefund({ ...ROW, account: 1244000, advance: 1244000, refundable: 977000 }, width);
    assert.deepEqual(await lines(page), [`На счёте ученика — ${sum(1244000)}`, `Останется на 3 урока после паузы, 23.11–30.11 — ${sum(267000)}. Ученик на них ещё придёт.`, `Можно вернуть — ${sum(977000)}`].map(plain));
    await shot(page, "y5-refund-next-month", width);
    await page.close();
  });

  test(`Y5 (${width}) вне паузы (kept 0): трёх строк нет, окно как было — «Можно вернуть: …» над полем; ответ старого сервера без новых полей тоже не падает`, async () => {
    const out = await openRefund({ ...ROW, kept: 0, kept_lessons: null, kept_from: null, kept_to: null, refundable: 444000 }, width);
    assert.equal(await out.page.locator('[data-testid="refund-kept"]').count(), 0);
    assert.match(plain(await out.page.locator('[role="dialog"]').innerText()), /Можно вернуть: 444 000 сум/);
    await shot(out.page, "y5-refund-outside-pause", width);
    await out.page.close();
    const old = await openRefund({ advance: 444000, refundable: 444000 }, width);
    assert.equal(await old.page.locator('[data-testid="refund-kept"]').count(), 0);
    assert.equal(old.errors.length, 0, old.errors.join("|"));
    await old.page.close();
  });
}
