// PAYROLL-MONTH B1, screens Э1 and Э2 in a real browser, on the server's OWN answers (tests/fixtures/payrollBasis): while the centre has not chosen what it pays for, «Зарплата» of the owner is the step
// «Как вы платите преподавателям?» (two cards, none chosen, «Продолжить» off) instead of the list, and «Моя зарплата» of a teacher says the server's sentence - neither is an error.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { answer, payrollServer, plain, WORLD_DAY } = require("./helpers/payroll-basis-answers.cjs");

const ctx = setup(test);
const OWNER = { role: "owner", org_role: "owner" };


async function open(state, { name = "monthPage", user = OWNER, width = 1280, extra = null, search = "month=2026-11", sheetId } = {}) {
  const run = await openPage(ctx.browser, "payroll-basis.entry.tsx", payrollServer(state, extra), { width, height: width === 375 ? 812 : 900, today: WORLD_DAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [name, user, { search, sheetId }]);
  return run;
}

for (const width of [1280, 1024, 375]) {
  test(`${width}: no basis - the step stands INSTEAD of the list; two cards, none chosen, «Продолжить» is off with its reason`, async () => {
    const { page, errors } = await open({ mode: "unset" }, { width });
    await page.waitForSelector('[data-testid="basis-step"]');
    await page.waitForSelector('[data-testid="basis-card-held"]');
    assert.equal(plain(await page.textContent("h1")), "Зарплата");
    assert.equal(plain(await page.textContent('[data-testid="basis-step"] h2')), "Как вы платите преподавателям?");
    // the server's own words, held first (the mock)
    const cards = (await page.locator('[data-testid^="basis-card-"]').evaluateAll((nodes) => nodes.map((node) => node.innerText))).map(plain);
    assert.equal(cards.length, 2);
    assert.match(cards[0], /^За все проведённые уроки Преподаватель получает за каждого ученика на проведённом уроке, оплатил ученик или нет\. Долги учеников на зарплату не влияют\. Урок, 9 учеников: 9 × 18 750 = 168 750 сум$/);
    assert.match(cards[1], /^За оплаченные уроки Преподаватель получает только за учеников, у которых урок оплачен\. За должника начислится, когда он оплатит\. 9 учеников, один не оплатил: 8 × 18 750 = 150 000 сум$/);
    assert.equal(await page.locator('input[type="radio"]:checked').count(), 0, "none is chosen beforehand");
    const button = page.getByRole("button", { name: "Продолжить" });
    assert.equal(await button.isDisabled(), true);
    assert.equal(plain(await page.textContent('[data-testid="basis-step-why"]')), "Выберите один из вариантов");
    assert.equal(plain(await page.textContent('[data-testid="basis-step-later"]')), answer("unset/basis").step_hint);
    assert.equal(answer("unset/basis").step_hint, "Изменить можно позже в настройках.", "the hint is the server's phrase");
    // nothing of the list: no month switcher, no table, no summary, no «Рассчитать всех»
    for (const gone of ['[data-testid="month-list"]', '[data-testid="payroll-month-summary"]', 'nav[aria-label="Месяц"]']) assert.equal(await page.locator(gone).count(), 0, gone);
    assert.equal(await page.getByRole("button", { name: "Рассчитать всех" }).count(), 0);
    const probe = await page.evaluate(layoutProbe, "body");
    assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
    assert.deepEqual(errors.filter((text) => !/Failed to load resource: the server responded with a status of 40[49]/.test(text)), []);
    await page.close();
  });
}

test("LESSON-TAILS Э9 / ЭФ14: there is NO line under the title (a general phrase adds nothing); «Изменить можно позже в настройках.» stays under the cards, nothing argues with it", async () => {
  const { page } = await open({ mode: "unset" });
  await page.waitForSelector('[data-testid="basis-step-later"]');   // the hint under the cards is the server's answer: it comes after the step itself (LESSONS 197 - read the result after its visible consequence)
  assert.equal(await page.locator('[data-testid="basis-step-lede"]').count(), 0, "no line under the title");
  const step = plain(await page.textContent('[data-testid="basis-step"]'));
  assert.ok(!/От этого зависит/.test(step), "the general phrase is gone");
  assert.ok(!/один раз/.test(step), "«Выберите один раз» is gone: the hint under the cards says it can be changed");
  assert.match(step, /Изменить можно позже в настройках\./);
  await page.close();
});

test("the cards are radios with names; choosing one switches «Продолжить» on and takes the reason away; the 1280 cards stand side by side, the 375 cards one under another", async () => {
  for (const width of [1280, 375]) {
    const { page } = await open({ mode: "unset" }, { width });
    await page.waitForSelector('[data-testid="basis-card-held"]');
    const radio = page.getByRole("radio", { name: /^За оплаченные уроки/ });
    await radio.check();
    assert.equal(await radio.isChecked(), true);
    assert.equal(await page.getByRole("button", { name: "Продолжить" }).isEnabled(), true);
    assert.equal(await page.locator('[data-testid="basis-step-why"]').count(), 0);
    assert.equal(await page.locator('[data-testid="basis-card-paid"]').getAttribute("data-selected"), "true");
    await page.evaluate(() => document.fonts.ready);
    const [a, b] = await page.evaluate((qs) => qs.map((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; }), ["held", "paid"].map((key) => `[data-testid="basis-card-${key}"]`));   // one frame
    if (width === 1280) assert.ok(Math.abs(a.y - b.y) < 2 && b.x > a.x, "side by side");
    else assert.ok(b.y > a.y + a.height - 1 && Math.abs(a.x - b.x) < 2, "one under another");
    await page.close();
  }
});

test("«Продолжить»: ONE PUT with the chosen basis, then the page reads its month again and shows the list (no second step, no error)", async () => {
  const state = { mode: "unset" };
  const { page, calls, errors } = await open(state);
  await page.waitForSelector('[data-testid="basis-card-held"]');
  await page.getByRole("radio", { name: /^За все проведённые уроки/ }).check();
  await page.getByRole("button", { name: "Продолжить" }).click();
  await page.waitForSelector('[data-testid="month-list"]');
  assert.deepEqual(state.puts, [{ basis: "held", expected: { basis: null, pending_from: null, change_immediate: true } }]);
  assert.equal(calls.filter((call) => call.method === "PUT").length, 1);
  assert.equal(await page.locator('[data-testid="basis-step"]').count(), 0);
  const months = calls.filter((call) => call.path === "/auth/org/payroll/months/2026-11").length;
  assert.equal(months, 2, "the refused read and the read after the choice");
  assert.equal(plain(await page.textContent('[data-testid="payroll-page-subtitle"]')).startsWith("2 преподавателя"), true);
  assert.deepEqual(errors.filter((text) => !/Failed to load resource: the server responded with a status of 40[49]/.test(text)), []);
  await page.close();
});

test("a refused choice stays on the step with the server's words and the button works again", async () => {
  const state = { mode: "unset", putFails: true };
  const { page } = await open(state);
  await page.waitForSelector('[data-testid="basis-card-held"]');
  await page.getByRole("radio", { name: /^За оплаченные уроки/ }).check();
  await page.getByRole("button", { name: "Продолжить" }).click();
  await page.waitForSelector('[data-testid="basis-step-error"]');
  assert.equal(plain(await page.textContent('[data-testid="basis-step-error"]')), answer("unset/put_value_invalid_422").detail.message, "the real 422 POLICY_VALUE_INVALID: the server's words");
  assert.equal(await page.getByRole("button", { name: "Продолжить" }).isEnabled(), true);
  assert.equal(await page.locator('[data-testid="basis-step"]').count(), 1);
  await page.close();
});

test("the variants do not load: a notice with «Повторить», never an empty step; the retry reads them again", async () => {
  const state = { mode: "unset", basisFails: true };
  const { page, calls } = await open(state);
  await page.waitForSelector('[data-testid="basis-step"]');
  await page.getByRole("button", { name: "Повторить" }).waitFor();
  assert.equal(await page.locator('[data-testid^="basis-card-"]').count(), 0);
  state.basisFails = false;
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.waitForSelector('[data-testid="basis-card-held"]');
  assert.equal(calls.filter((call) => call.path === "/auth/org/payroll/basis").length, 2);
  await page.close();
});

test("a basis that disappears under an open page (409 of «Рассчитать всех») shows the step, not a toast of an error", async () => {
  const state = { mode: "held" };
  const { page } = await open(state);
  await page.waitForSelector('[data-testid="month-list"]');
  state.mode = "unset";
  await page.getByRole("button", { name: "Рассчитать всех" }).click();
  await page.waitForSelector('[data-testid="basis-step"]');
  assert.equal(await page.locator('[data-testid="month-list"]').count(), 0);
  assert.equal(await page.locator('[role="alert"]').count(), 0, "no error notice");
  await page.close();
});

test("the step is named once: the heading says the title, the group has its own legend; the NAME of a radio is its card's title, the text and the example describe it", async () => {
  const { page } = await open({ mode: "unset" });
  await page.waitForSelector('[data-testid="basis-card-held"]');
  assert.equal(await page.getByText("Как вы платите преподавателям?", { exact: true }).count(), 1);
  assert.equal(await page.getByRole("heading", { name: "Как вы платите преподавателям?" }).count(), 1);
  assert.equal(await page.getByRole("region", { name: "Как вы платите преподавателям?" }).count(), 0, "the section does not repeat the title as its own name");
  assert.equal(await page.getByRole("group", { name: "Как вы платите преподавателям?" }).count(), 0);
  const radio = page.getByRole("radio", { name: "За оплаченные уроки", exact: true });
  assert.equal(await radio.count(), 1);
  const described = await radio.evaluate((node) => node.getAttribute("aria-describedby").split(" ").map((id) => document.getElementById(id).innerText.replace(/\s+/g, " ").trim()));
  assert.match(described[0], /^Преподаватель получает только за учеников, у которых урок оплачен/);
  assert.match(described[1], /^9 учеников, один не оплатил: 8 × 18/);
  await page.close();
});

test("another owner has chosen already (409 PAYROLL_BASIS_CHANGED of the real answers): the step says the server's sentence and what is chosen now, offers NO second choice (the basis is changed in the settings only); «Продолжить» opens the list under the current state without another write", async () => {
  const stale = answer("unset/put_step_already_chosen_409");
  const state = { mode: "unset", putRefused: "unset/put_step_already_chosen_409" };
  const { page, calls } = await open(state);
  await page.waitForSelector('[data-testid="basis-card-held"]');
  await page.getByRole("radio", { name: "За оплаченные уроки", exact: true }).check();
  await page.getByRole("button", { name: "Продолжить" }).click();
  await page.waitForSelector('[data-testid="basis-step-error"]');
  assert.equal(plain(await page.textContent('[data-testid="basis-step-error"]')), "Настройку уже изменили: проверьте и выберите ещё раз");
  assert.equal(plain(await page.textContent('[data-testid="basis-step-current"]')), `Сейчас выбрано: ${stale.detail.current.since_line}`);
  assert.equal(stale.detail.current.since_line, "За все проведённые уроки · действует с самого начала", "the real answer: held is chosen");
  assert.equal(await page.locator('[data-testid^="basis-card-"]').count(), 0, "no cards: the second choice is not offered");
  assert.equal(await page.locator('input[type="radio"]').count(), 0);
  assert.equal(await page.locator('[data-testid="basis-step-why"]').count(), 0, "nothing is left to choose, so no reason for a switched-off button");
  assert.equal(await page.getByRole("button", { name: "Продолжить" }).isEnabled(), true);
  state.putRefused = null;
  state.mode = "held";                                  // the server has a basis: the list of the month opens
  await page.getByRole("button", { name: "Продолжить" }).click();
  await page.waitForSelector('[data-testid="month-list"]');
  assert.deepEqual(state.puts.map((put) => put.expected), [{ basis: null, pending_from: null, change_immediate: true }], "ONE write only, the refused one: «Продолжить» writes nothing");
  assert.equal(calls.filter((call) => call.method === "PUT").length, 1);
  assert.equal(await page.locator('[data-testid="basis-step"]').count(), 0);
  await page.close();
});

test("the SHEET page of a centre without a basis shows the step (not an error); after the choice it reads the sheet again", async () => {
  const state = { mode: "unset" };
  const { page } = await open(state, { name: "sheetPage", search: "", sheetId: answer("held/sheet_get").id });
  await page.waitForSelector('[data-testid="basis-step"]');
  assert.equal(plain(await page.textContent("h1")), "Зарплата");
  assert.equal(await page.locator('[role="alert"]').count(), 0);
  await page.close();
});

test("the Excel of a SHEET (409 PAYROLL_BASIS_REQUIRED of the download, the basis gone meanwhile) shows the step, not a toast", async () => {
  const state = { mode: "held", sheetSaved: true };
  const { page } = await open(state, { name: "sheetPage", search: "", sheetId: answer("held/sheet_get").id });
  await page.waitForSelector('[data-testid="payroll-total"]');
  state.mode = "unset";
  await page.getByRole("button", { name: "Скачать Excel" }).click();
  await page.waitForSelector('[data-testid="basis-step"]');
  assert.equal(await page.locator('[data-testid="payroll-total"]').count(), 0);
  assert.equal(await page.locator('[role="alert"]').count(), 0, "no error notice");
  await page.close();
});

test("the Excel of the month (409 PAYROLL_BASIS_REQUIRED of the download, the basis gone meanwhile) shows the step, not a toast", async () => {
  const state = { mode: "held", sheetSaved: true };
  const { page } = await open(state);
  await page.waitForSelector('[data-testid="month-list"]');
  state.mode = "unset";
  await page.getByRole("button", { name: "Скачать Excel" }).click();
  await page.waitForSelector('[data-testid="basis-step"]');
  assert.equal(await page.locator('[data-testid="month-list"]').count(), 0);
  assert.equal(await page.locator('[role="alert"]').count(), 0, "no error notice");
  await page.close();
});
