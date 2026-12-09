// PAYROLL-MONTH B1, screen Э4 in a real browser, on the server's OWN answers (tests/fixtures/payrollBasis): the screens of the payroll in a month paid «за все проведённые уроки» have no column «Без оплаты»,
// no «начислить», no grey cells, no «не оплачено», no warning about the unpaid; under the title stands what the month is paid for (the server's words of THIS month).  The same page on `paid` keeps all of it.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { answer, payrollServer, plain, WORLD_DAY } = require("./helpers/payroll-basis-answers.cjs");

const ctx = setup(test);
const OWNER = { role: "owner", org_role: "owner" };
const NOISE = /Failed to load resource: the server responded with a status of 40[49]/;
// («Начислено на сегодня» is the headline of an open month, it is not about the unpaid)
const UNPAID_WORDS = /без оплаты|не оплачен|неоплачен|начислить|не начислены|\bначислены\b/i;

async function open(state, { name = "monthPage", width = 1280, search = "month=2026-11", sheetId = null } = {}) {
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", payrollServer(state), { width, height: width === 375 ? 812 : 900, today: WORLD_DAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [name, OWNER, { search, sheetId }]);
  return run;
}
async function preview(state, width = 1280) {
  const run = await open(state, { width });
  await run.page.waitForSelector('[data-testid="month-list"]');
  await run.page.getByRole("button", { name: "Рассчитать всех" }).click();
  await run.page.waitForSelector('section[aria-label="Предпросмотр расчёта"] table');
  return run;
}
const text = (page, selector) => page.locator(selector).first().evaluate((node) => node.innerText);

for (const [mode, words] of [["held", "за все проведённые уроки"], ["paid", "за оплаченные уроки"]]) {
  test(`${mode}: under the title of the month list stands «${words}» (the server's words of this month), quietly`, async () => {
    const { page } = await open({ mode });
    await page.waitForSelector('[data-testid="month-list"]');
    assert.equal(plain(await page.textContent('[data-testid="payroll-basis-words"]')), `· ${words}`);
    assert.match(plain(await page.textContent('[data-testid="payroll-page-subtitle"]')), new RegExp(`^2 преподавателя · ${words}$`));
    assert.match(await page.locator('[data-testid="payroll-basis-words"]').getAttribute("class"), /text-slate-500/, "quiet");
    await page.close();
  });
}

test("held, the preview of a calculation: no column «Без оплаты», no «начислить», no grey cells, no warning about the unpaid - and the total is the server's 756 250", async () => {
  const { page, errors } = await preview({ mode: "held" });
  const section = 'section[aria-label="Предпросмотр расчёта"]';
  assert.equal(await page.locator(`${section} th:has-text("Без оплаты")`).count(), 0);
  assert.equal(await page.locator(`${section} input[type="checkbox"]`).count(), 0, "no «начислить» box");
  assert.equal(await page.locator(`${section} th:has-text("Засчитано")`).count() > 0, true, "the counted column stays");
  const heads = (await page.locator(`${section} table`).first().locator("thead th").evaluateAll((nodes) => nodes.map((node) => node.innerText.split("\n")[0]))).map(plain);
  assert.deepEqual(heads.filter((head) => head !== ""), ["Ученик", "Цена в месяц", "Засчитано", "Заработано"]);
  // open the dates of the first block: no dashed unpaid cell, no «не оплачено» in the legend
  await page.getByRole("button", { name: "По датам" }).first().click();
  assert.equal(await page.locator(`${section} .border-dashed`).filter({ hasText: /^1/ }).count(), 0);
  const body = await text(page, section);
  assert.doesNotMatch(body, UNPAID_WORDS);
  const legend = plain(await page.locator(`${section} ul[aria-label="Обозначения"]`).innerText());
  assert.match(legend, /Ждёт — уважительная, решение ещё не принято/, "the legend explains the pending mark on the screen");
  assert.doesNotMatch(legend, /не оплачен/, "held: no unpaid mark in the legend");
  assert.equal(plain(await page.textContent('[data-testid="payroll-total"]')), "756 250 сум");
  const facts = plain(await page.textContent('[data-testid="payroll-facts"]'));
  assert.doesNotMatch(facts, /без оплаты/);
  assert.match(facts, /засчитано 39 посещений/);
  assert.deepEqual(errors.filter((t) => !NOISE.test(t)), []);
  await page.close();
});

test("paid, the same preview keeps what it had: the column «Без оплаты», the box «начислить» of the debtor, the warning's words in the facts line, total 718 750 - and ticking it moves the sum by the two lessons (to 756 250)", async () => {
  const { page } = await preview({ mode: "paid" });
  const section = 'section[aria-label="Предпросмотр расчёта"]';
  const heads = (await page.locator(`${section} table`).first().locator("thead th").evaluateAll((nodes) => nodes.map((node) => node.innerText.split("\n")[0]))).map(plain);
  assert.ok(heads.includes("Без оплаты"));
  assert.equal(plain(await page.textContent('[data-testid="payroll-total"]')), "718 750 сум");
  assert.match(plain(await page.textContent('[data-testid="payroll-facts"]')), /без оплаты 2 посещения у 1 ученика/);
  const box = page.getByRole("checkbox", { name: /^Начислить за неоплаченные уроки \(2\): Жураев Санжар/ });
  await box.check();
  assert.equal(plain(await page.textContent('[data-testid="payroll-total"]')), "756 250 сум", "the client's formula = the server's `held` sum");
  await page.close();
});

test("held: saving sends no «начислить» override at all (the server refuses one in this month)", async () => {
  const state = { mode: "held" };
  const { page, calls } = await preview(state);
  await page.getByRole("button", { name: "Сохранить" }).first().click();
  await page.waitForFunction(() => true);
  await page.waitForTimeout(300);
  const post = calls.find((call) => call.method === "POST" && call.path === "/auth/org/payroll/sheets");
  assert.ok(post, "the sheet was sent");
  assert.doesNotMatch(JSON.stringify(post.body), /include_unpaid":\s*true/);
  await page.close();
});

test("held, «Как считается»: the explanation has no «Без оплаты», no «начислить», no «покрыт оплатой»; on paid it still has them", async () => {
  for (const [mode, expectUnpaid] of [["held", false], ["paid", true]]) {
    const { page } = await open({ mode });
    await page.waitForSelector('[data-testid="month-list"]');
    await page.getByRole("button", { name: "Ещё: как считается, делитель" }).click();
    await page.getByRole("menuitem", { name: "Как считается" }).click();
    const dialog = page.getByRole("dialog", { name: "Как считается зарплата" });
    const body = await dialog.innerText();
    if (expectUnpaid) { assert.match(body, /Без оплаты/); assert.match(body, /начислить/); }
    else { assert.doesNotMatch(body, /Без оплаты|начислить|покрыт оплатой|неоплаченные/); assert.match(body, /Оплатил ученик или нет — на зарплату не влияет/); }
    await page.close();
  }
});

for (const width of [1280, 1024, 375]) {
  test(`${width}: held - the month list and the preview fit the screen (nothing leaves its box, no sideways scroll of the page)`, async () => {
    const { page, errors } = await preview({ mode: "held" }, width);
    let probe = await page.evaluate(layoutProbe, 'section[aria-label="Предпросмотр расчёта"]');
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    // with the dates open the grid scrolls inside its own box by design (a sticky column of names): the page itself must not scroll
    await page.getByRole("button", { name: "По датам" }).first().click();
    probe = await page.evaluate(layoutProbe, "body");
    assert.equal(probe.scroll > 0, false);
    assert.deepEqual(errors.filter((t) => !NOISE.test(t)), []);
    await page.close();
  });
}

test("the saved sheet of a month on `held` (its own `pay_basis`): the words under the title, no column «Без оплаты», no «начислить», no warning of the unpaid; the saved sum 756 250", async () => {
  const state = { mode: "held", sheetSaved: true };
  const id = answer("held/sheet_get").id;
  const { page, errors } = await open(state, { name: "sheetPage", search: "", sheetId: id });
  await page.waitForSelector('[data-testid="payroll-total"]');
  // pack 4 (LESSONS 146): the first line is the month and its state; the basis is a quiet line of its own under it, the server's words with no dot before them
  assert.match(plain(await page.locator("header p").first().innerText()), /^Ведомость за ноябрь 2026/);
  assert.doesNotMatch(plain(await page.locator("header p").first().innerText()), /за все проведённые уроки/, "the basis is not a piece of the first line");
  assert.equal(plain(await page.textContent('[data-testid="payroll-basis-words"]')), "за все проведённые уроки");
  assert.equal(await page.locator('th:has-text("Без оплаты")').count(), 0);
  assert.equal(await page.locator('input[type="checkbox"]').count(), 0);
  assert.doesNotMatch(await page.locator("main").innerText(), UNPAID_WORDS);
  assert.deepEqual(errors.filter((t) => !NOISE.test(t)), []);
  await page.close();
});

test("the saved sheet of a month on `paid` keeps its column and its words «за оплаченные уроки»", async () => {
  const state = { mode: "paid", sheetSaved: true };
  const { page } = await open(state, { name: "sheetPage", search: "", sheetId: answer("paid/sheet_get").id });
  await page.waitForSelector('[data-testid="payroll-total"]');
  assert.equal(plain(await page.textContent('[data-testid="payroll-basis-words"]')), "за оплаченные уроки");
  assert.ok(await page.locator('th:has-text("Без оплаты")').count() > 0);
  await page.close();
});

// «Как считается» follows the basis of THE MONTH on the screen (it replaces the checks of the source text: which basis the menu is given is what the owner reads in the dialog)
const HELD_LINE = /Оплатил ученик или нет — на зарплату не влияет/;
const PAID_LINE = /пунктирная «1», столбец «Без оплаты»/;
async function explanation(page) {
  await page.getByRole("button", { name: "Ещё: как считается, делитель" }).click();
  await page.getByRole("menuitem", { name: "Как считается" }).click();
  const dialog = page.getByRole("dialog", { name: "Как считается зарплата" });
  await dialog.waitFor();
  return plain(await dialog.innerText());
}
for (const [mode, yes, no] of [["held", HELD_LINE, PAID_LINE], ["paid", PAID_LINE, HELD_LINE]]) {
  test(`${mode}: the month page explains the calculation of THIS basis («Как считается»)`, async () => {
    const { page } = await open({ mode });
    await page.waitForSelector('[data-testid="month-list"]');
    const body = await explanation(page);
    assert.match(body, yes);
    assert.doesNotMatch(body, no);
    assert.equal(/«начислить»/.test(body), mode === "paid");
    await page.close();
  });
  test(`${mode}: the saved sheet explains the calculation of its OWN basis («Как считается»)`, async () => {
    const { page } = await open({ mode, sheetSaved: true }, { name: "sheetPage", search: "", sheetId: answer(`${mode}/sheet_get`).id });
    await page.waitForSelector('[data-testid="payroll-total"]');
    const body = await explanation(page);
    assert.match(body, yes);
    assert.doesNotMatch(body, no);
    await page.close();
  });
}
