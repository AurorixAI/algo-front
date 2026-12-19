// ALGO-64 «От какой цены считаем зарплату», screens Э1-Э7 of PAYROLL_PRICE_BASE_SPEC.md (rev3) in a real browser (headless Chromium, the CSS of the project): the second row of «Настройки → Зарплата» (the shared component of a rule),
// the window with the cards of ONE height, the block «что изменится» (a request of its own: skeleton, ready, failed with «Повторить»), the waiting change and its withdrawal, the stale write (409), the sheet with the quiet line
// of the price of the student, the quiet sentence of the server under the sum in the two windows of the price, the hint of «Моя зарплата».  Every word and number is the server's: the answers below are SAMPLES of the contract of
// the spec (the server of the part is written in parallel; the forms are checked against it when its head is known) - the screen counts nothing (143, 151).  The day of the mock: 15.12.2026 (the change acts from 01.01.2027).
// LEDGER_PRICE_SHOTS=1 writes the snapshots of the states to artifacts/design-payroll-price-base/shots/ (1280 / 1024 / 375).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { start, plain, conflict, root } = require("./helpers/money1-v.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { assertButtonsFit } = require("./helpers/button-fit.cjs");
const { answer, payrollServer } = require("./helpers/payroll-basis-answers.cjs");
const A = require("./helpers/my-payroll-answers.cjs");
const { deferred } = require("./helpers/dom-answers.cjs");

require("./helpers/money1-env.cjs");
const SHOTS = path.join(root, "..", "artifacts", "design-payroll-price-base", "shots");
const WANT_SHOTS = Boolean(process.env.LEDGER_PRICE_SHOTS);
const WIDTHS = WANT_SHOTS ? [1280, 1024, 375] : [1280, 375];
const TODAY = "2026-12-15";
const OWNER = { role: "owner", org_role: "owner" };
const NB = " ";
let browser;
test.before(async () => { browser = await start(); if (WANT_SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
test.after(async () => { await browser.close(); });

const noise = (errors) => errors.filter((text) => !/404|403|409|422|500|503|Failed to load resource/.test(text));
const shot = async (page, name, width, scrollTo = null) => {
  if (!WANT_SHOTS) return;
  if (scrollTo) await page.locator(scrollTo).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);          // the window finishes sliding in
  await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) });
};

// ═══════════════════════════════════════ the answers of the server (samples of the contract, spec С1 / С5)
const OPTIONS = [
  { value: "student", words: "от цены ученика", title: "От цены ученика", text: "Процент считается от того, что платит ученик. Индивидуальная цена меняет и зарплату преподавателя.", example: "За урок 15 000 сум" },
  { value: "group", words: "от цены группы", title: "От цены группы", text: "Процент считается от цены группы. Индивидуальная цена ученика зарплату преподавателя не меняет.", example: "За урок 18 750 сум" },
];
const INFO = (extra = {}) => ({
  label: "От какой цены считаем зарплату", price_base: "student", words: "от цены ученика", since: null, since_text: "с самого начала", since_line: "От цены ученика · действует с самого начала",
  pending: null, pending_line: null, cancel_label: null, options: OPTIONS, current_month: "2026-12", change_from: "2027-01", change_from_text: "1 января",
  change_text: "Начнёт действовать с 1 января. Декабрь и прошлые месяцы не меняются.", change_immediate: false, change_button: "Изменить с 1 января",
  modal_title: "От какой цены считаем зарплату?", current_line: "Сейчас: от цены ученика", example_line: "Пример: группа 450 000, ученик платит 360 000, преподаватель получает 50 %", same_reason: "Выберите другой вариант", ...extra,
});
const PENDING = { price_base: "group", words: "от цены группы", from_month: "2027-01", from_text: "1 января", from_day_text: "1 января" };
const WAITING = INFO({ pending: PENDING, pending_line: "С 1 января: от цены группы", cancel_label: "Отменить смену с 1 января" });
const PREVIEW = {
  change_text: "Начнёт действовать с 1 января. Декабрь и прошлые месяцы не меняются.",
  students_text: "У 7 учеников сейчас индивидуальная цена.",
  example_text: "Пример за ноябрь по текущим данным: зарплата 4 440 000 вместо 4 125 000 сум, на 315 000 больше.",
};
PREVIEW.lines = [PREVIEW.change_text, PREVIEW.students_text, PREVIEW.example_text];
const withLines = (preview) => ({ ...preview, lines: [preview.change_text, preview.students_text, preview.example_text, preview.groups_text].filter(Boolean) });
const PREVIEW_NONE = withLines({ change_text: PREVIEW.change_text, students_text: "Учеников с индивидуальной ценой сейчас нет: зарплата не изменится." });
const PREVIEW_GAPS = withLines({ ...PREVIEW, groups_text: "В 2 группах цена группы не задана: там зарплата считается от цены ученика." });
const PREVIEW_CANCEL = withLines({ change_text: "Смена с 1 января отменится." });
const GROUP_LINE = "Начнёт действовать с 1 января. Декабрь и прошлые месяцы не меняются.";

/** The server of the settings page: the routes of the basis (the real answers of the fixtures) + the routes of the price base by `state`. */
function priceServer(state) {
  state.info ??= INFO();
  state.calls = [];
  state.puts = [];
  state.deletes = [];
  state.previews = [];
  return payrollServer({ mode: "paid", ...(state.basis ?? {}) }, (request) => {
    if (!request.path.startsWith("/auth/org/payroll/price-base")) return null;      // NOT async: a promise is always «an answer» for the basis server below
    return priceRoute(request);
  });
  async function priceRoute(request) {
    state.calls.push(`${request.method} ${request.path}${request.query ? `?${request.query}` : ""}`);
    if (request.path.endsWith("/preview")) {
      const value = new URLSearchParams(request.query).get("value");
      state.previews.push(value);
      if (state.hold) await state.hold.promise;
      if (state.previewRefused && state.previewRefused()) return { status: 422, json: { detail: { code: "PRICE_BASE_NOT_NOW", message: "Эту основу сейчас менять нельзя" } } };
      if (state.previewFails && state.previewFails()) return state.previewFailure ? state.previewFailure() : { status: 500, json: { detail: { code: "UNAVAILABLE", message: "Сервис недоступен" } } };
      return { json: (state.previewBy ?? {})[value] ?? PREVIEW };
    }
    if (request.method === "DELETE") { state.deletes.push(request.query); state.info = state.deleteAnswer ?? INFO(); return { json: state.info }; }
    if (request.method === "PUT") {
      state.puts.push(request.body);
      if (state.putRefused) return conflict("PAYROLL_PRICE_BASE_CHANGED", "Настройку уже изменили: проверьте, что выбрано сейчас", { current: state.putRefused });
      state.info = state.putAnswer ?? WAITING;
      return { json: state.info };
    }
    return { json: state.info };
  }
}
async function openSettings(state, { width = 1280, wait = '[data-testid="price-base-setting"]' } = {}) {
  const run = await openPage(browser, "payroll-basis.entry.tsx", priceServer(state), { width, height: width === 375 ? 812 : 900, today: TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["settings", OWNER, { search: "section=payroll" }]);
  await run.page.waitForSelector(wait);
  return run;
}
const rect = (page, selector) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: r.width }; }, selector);
/** `scope`: the block the frame is about (the tabs of the settings page are a scroller of their own on a phone - not ours). */
const noSideways = async (page, label, scope = "body") => {
  const facts = await page.evaluate(layoutProbe, scope);
  assert.equal(facts.scroll, 0, `${label}: sideways scroll`);
  assert.deepEqual(facts.bad, [], `${label}: ${facts.bad.join(" | ")}`);
};
const cardHeights = (page) => page.evaluate(() => [...document.querySelectorAll('[role="dialog"] [data-choice-card]')].map((el) => Math.round(el.getBoundingClientRect().height * 10) / 10));
/** Э7: no line of the new words starts with a dash or a «·» (a phone), and no number is left alone before its word at the end of a line (the pieces are bound by non-breaking spaces). */
async function noDashStarts(page, selector) {
  const bad = await page.evaluate((sel) => {
    const out = [];
    for (const el of document.querySelectorAll(sel)) {
      const range = document.createRange();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent;
        let lineTop = null;
        for (let i = 0; i < text.length; i += 1) {
          range.setStart(node, i); range.setEnd(node, i + 1);
          const rects = range.getClientRects();
          if (!rects.length) continue;
          const top = Math.round(rects[0].top);
          if (lineTop === null || top > lineTop + 4) { lineTop = top; if (/[—–·]/.test(text[i]) && (i === 0 || /\s/.test(text[i - 1]))) out.push(`«${text.slice(Math.max(0, i - 12), i + 12)}»`); }
        }
      }
    }
    return out;
  }, selector);
  assert.deepEqual(bad, [], `a line starts with a dash / dot: ${bad.join(" ")}`);
}

// ═══════════════════════════════════════ Э1 (кадры P1, P1t, P3, P1p): the second row of the same component
for (const width of WIDTHS) {
  test(`Э1 (${width}): the row «От какой цены считаем зарплату» is the second instance of the row of the basis - the same classes, the buttons on one vertical, ONE step between the rows and the divisor; the names of the buttons carry the label of the row`, async () => {
    const state = {};
    const run = await openSettings(state, { width });
    await run.page.waitForSelector('[data-testid="basis-setting"]');
    assert.equal(plain(await run.page.textContent('[data-testid="price-base-setting"] p')), "От какой цены считаем зарплату", "кадр P1: the label");
    assert.equal(plain(await run.page.textContent('[data-testid="price-base-row"]')), "От цены ученика · действует с самого начала", "the value as the server said it");
    assert.equal(await run.page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).count(), 1);
    assert.equal(await run.page.getByRole("button", { name: "Изменить: От какой цены считаем зарплату" }).count(), 1);
    assert.equal(plain(await run.page.locator('[data-testid="price-base-change"]').textContent()), "Изменить…");
    // the same look: the label, the value and the button carry the same classes in both rows
    const looks = await run.page.evaluate(() => ["basis", "price-base"].map((id) => { const root = document.querySelector(`[data-testid="${id}-setting"]`); const label = root.querySelector("p"); const row = root.querySelector(`[data-testid="${id}-row"]`); const button = root.querySelector(`[data-testid="${id}-change"]`); return [label.className, row.className, button.className, root.className]; }));
    assert.deepEqual(looks[1], looks[0], "the second row is not told from the first one by its look");
    const [b1, b2] = [await rect(run.page, '[data-testid="basis-change"]'), await rect(run.page, '[data-testid="price-base-change"]')];
    if (width >= 768) assert.ok(Math.abs(b1.left - b2.left) <= 1 && Math.abs(b1.right - b2.right) <= 1, `the buttons of the two rows stand on one vertical: ${b1.left} / ${b2.left}`);
    // макет P1 / п.8: the step «row 1 -> row 2» equals the step «row 2 -> the divisor»
    await run.page.locator("#payroll-divisor").waitFor();
    await run.page.locator('[data-testid="basis-row"]').waitFor();      // both rows are read (a row that still loads is a spinner of another height: the step is measured on the finished page)
    await run.page.waitForTimeout(300);
    const [r1, r2, divisor] = [await rect(run.page, '[data-testid="basis-setting"]'), await rect(run.page, '[data-testid="price-base-setting"]'), await rect(run.page, 'label[for="payroll-divisor"]')];
    const step1 = r2.top - r1.bottom;
    const step2 = divisor.top - r2.bottom;
    assert.ok(Math.abs(step1 - step2) <= 1, `the step between the rows (${step1}) is the step before the divisor (${step2})`);
    await shot(run.page, "P1-settings", width, '[data-testid="price-base-setting"]');
    await noSideways(run.page, `settings ${width}`, '[data-testid="price-base-setting"]');
    assert.ok(noise(run.errors).length === 0, run.errors.join("|"));
    await run.page.close();
  });
}

for (const width of WIDTHS) {
  test(`Э1 (${width}): a waiting change is a line with a quiet «Отменить» (its own DELETE, no PUT); a failed read of the second row says so and the first row is not touched`, async () => {
    const state = { info: WAITING, deleteAnswer: INFO() };
    const run = await openSettings(state, { width });
    await run.page.waitForSelector('[data-testid="price-base-pending"]');
    assert.equal(plain(await run.page.locator('[data-testid="price-base-pending"] span').textContent()), "С 1 января: от цены группы");
    const cancel = run.page.getByRole("button", { name: "Отменить смену с 1 января", exact: true });
    assert.equal(plain(await cancel.textContent()), "Отменить");
    assert.equal(plain(await run.page.textContent('[data-testid="price-base-row"]')), "От цены ученика · действует с самого начала", "the value in force is not changed by a waiting change");
    await shot(run.page, "P3-pending", width, '[data-testid="price-base-pending"]');
    await noSideways(run.page, `pending ${width}`, '[data-testid="price-base-setting"]');
    const box = await run.page.locator('[data-testid="price-base-pending"]').boundingBox();
    assert.ok(box.x + box.width <= width, "the line and the button are not cut");
    await cancel.click();
    await run.page.waitForFunction(() => !document.querySelector('[data-testid="price-base-pending"]'));
    assert.deepEqual([state.deletes, state.puts], [["from=2027-01"], []]);
    await run.page.close();
  });
}

test("Э1: the second row that could not be read says so with «Повторить»; the row of the basis stays", async () => {
  const state = {};
  const base = priceServer(state);
  let fail = true;
  const run = await openPage(browser, "payroll-basis.entry.tsx", async (request) => (request.path === "/auth/org/payroll/price-base" && request.method === "GET" && fail ? { status: 500, json: { detail: "boom" } } : base(request)), { width: 1280, height: 900, today: TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["settings", OWNER, { search: "section=payroll" }]);
  await run.page.waitForSelector('[data-testid="price-base-setting-error"]');
  assert.equal(await run.page.locator('[data-testid="basis-row"]').count(), 1, "the first row is there");
  fail = false;
  await run.page.locator('[data-testid="price-base-setting-error"] button').click();
  await run.page.waitForSelector('[data-testid="price-base-row"]');
  await run.page.close();
});

// ═══════════════════════════════════════ Э2 + Э3: the window - the cards of ONE height, the example, the block «что изменится»
for (const width of WIDTHS) {
  test(`Э2 / Э3 (${width}, кадры P2a, P2, P2n, P2g, P2p): the window opens on the value in force (the button is off with «Выберите другой вариант»); choosing another card asks the preview - a skeleton of the place of the block, then the server's lines, each its own; the button names the month; the cards are of ONE height`, async () => {
    const state = { hold: deferred() };
    const run = await openSettings(state, { width });
    await run.page.getByRole("button", { name: "Изменить: От какой цены считаем зарплату" }).click();
    const dialog = run.page.getByRole("dialog", { name: "От какой цены считаем зарплату?" });
    await dialog.waitFor();
    assert.equal(plain(await dialog.locator('[data-modal-part="header"]').innerText()), "От какой цены считаем зарплату? Сейчас: от цены ученика");
    // кадр P2a: the value in force is chosen, no block, the button off with its reason; nothing asked
    assert.equal(await dialog.getByRole("radio", { name: /^От цены ученика/ }).isChecked(), true);
    assert.equal(await dialog.locator('[data-testid="price-base-preview"], [data-testid="price-base-preview-loading"]').count(), 0, "no block while the value in force is chosen");
    const submit = dialog.getByRole("button", { name: "Изменить с 1 января" });
    assert.equal(await submit.isDisabled(), true);
    assert.equal(plain(await dialog.locator('[data-testid="confirm-why"]').textContent()), "Выберите другой вариант");
    assert.deepEqual(state.previews, [], "the preview is not asked for the value in force");
    assert.equal(plain(await dialog.locator('[data-testid="price-base-intro"]').textContent()), `Пример: группа 450${NB}000, ученик платит 360${NB}000, преподаватель получает 50${NB}%`.replace(/ /g, " "), "the example over the cards (MOCK_FIX1 п.1)");
    assert.equal(await dialog.locator('[data-testid="price-base-intro"]').evaluate((el) => parseFloat(getComputedStyle(el).fontSize)) >= 12, true, "not smaller than 12 px");
    const cards = (await dialog.locator("[data-choice-card]").allInnerTexts()).map(plain);
    assert.deepEqual(cards, [
      `От цены ученика Процент считается от того, что платит ученик. Индивидуальная цена меняет и зарплату преподавателя. За урок 15${NB}000${NB}сум`.replace(/ /g, " "),
      `От цены группы Процент считается от цены группы. Индивидуальная цена ученика зарплату преподавателя не меняет. За урок 18${NB}750${NB}сум`.replace(/ /g, " "),
    ].map(plain), "the words of the cards are the words of the mock");
    const idle = await cardHeights(run.page);
    assert.ok(Math.abs(idle[0] - idle[1]) <= 1, `LESSONS 235: the two cards are of one height (${idle})`);
    await shot(run.page, "P2a-open", width);
    // choosing the other card: the skeleton, then the lines
    await dialog.getByRole("radio", { name: /^От цены группы/ }).check();
    await dialog.locator('[data-testid="price-base-preview-loading"]').waitFor();
    assert.equal(await submit.isDisabled(), true, "while it loads the change is off");
    assert.equal(plain(await dialog.locator('[data-testid="confirm-why"]').textContent()), "Считаем, что изменится…");
    const skeleton = await rect(run.page, '[data-testid="price-base-preview-loading"]');
    state.hold.open();
    await dialog.locator('[data-testid="price-base-preview"]').waitFor();
    const lines = (await dialog.locator('[data-testid="price-base-preview"] p').allInnerTexts()).map(plain);
    assert.deepEqual(lines, [PREVIEW.change_text, PREVIEW.students_text, PREVIEW.example_text].map(plain), "the server's lines, one per paragraph, in the order of the mock");
    const block = await rect(run.page, '[data-testid="price-base-preview"]');
    assert.ok(block.height >= skeleton.height - 1, `the block is not lower than the place the skeleton held (${skeleton.height} / ${block.height})`);
    assert.deepEqual(state.previews, ["group"], "ONE request, for the chosen value");
    assert.equal(await submit.isEnabled(), true);
    for (const line of await dialog.locator('[data-testid="price-base-preview"] p').allTextContents()) assert.ok(!/\d [а-яё%]| [—–]/i.test(line), `non-breaking spaces between a number and its word and before a dash: «${line}»`);
    const chosen = await cardHeights(run.page);
    assert.ok(Math.abs(chosen[0] - chosen[1]) <= 1, `the cards stay of one height after the block (${chosen})`);
    await shot(run.page, "P2-group", width);
    // Э11 (fix-stage): the sample is the real sentence of the server («за ноябрь» - the accusative, not «на ноябре»); the snapshot of the window with it
    assert.match(lines[2], /^Пример за ноябрь по текущим данным: /, "the example line of the server");
    if (process.env.LEDGER_SHOTS) { await run.page.waitForTimeout(350); await run.page.screenshot({ path: path.join(root, "..", "artifacts", "design-ledger-freeze", "shots", `S-E5-price-base-${width}.png`) }); }
    await noSideways(run.page, `window ${width}`, '[role="dialog"]');
    await assertButtonsFit(run.page, `Э1 (fix-stage) окно «От какой цены» ${width}: «Изменить с 1 января» is read whole`);
    await noDashStarts(run.page, '[role="dialog"] [data-testid="price-base-preview"] p, [role="dialog"] [data-testid="price-base-intro"], [role="dialog"] [data-choice-card] span');
    // the write carries what the owner SAW
    await submit.click();
    await run.page.waitForSelector('[data-testid="price-base-pending"]');
    assert.deepEqual(state.puts, [{ price_base: "group", expected: { price_base: "student", pending_from: null } }]);
    assert.equal(plain(await run.page.locator('[data-testid="price-base-pending"] span').textContent()), "С 1 января: от цены группы", "the waiting change stands as a line");
    assert.ok(noise(run.errors).length === 0, run.errors.join("|"));
    await run.page.close();
  });
}

test("Э3 (кадры P2n, P2g): no student with an own price - one sentence instead of two; groups without a price - one more line; each line is the server's", async () => {
  for (const [name, preview, expected] of [
    ["P2n", PREVIEW_NONE, [PREVIEW_NONE.change_text, PREVIEW_NONE.students_text]],
    ["P2g", PREVIEW_GAPS, [PREVIEW_GAPS.change_text, PREVIEW_GAPS.students_text, PREVIEW_GAPS.example_text, PREVIEW_GAPS.groups_text]],
  ]) {
    for (const width of WIDTHS) {
      const state = { previewBy: { group: preview } };
      const run = await openSettings(state, { width });
      await run.page.getByRole("button", { name: "Изменить: От какой цены считаем зарплату" }).click();
      const dialog = run.page.getByRole("dialog");
      await dialog.getByRole("radio", { name: /^От цены группы/ }).check();
      await dialog.locator('[data-testid="price-base-preview"]').waitFor();
      assert.deepEqual((await dialog.locator('[data-testid="price-base-preview"] p').allInnerTexts()).map(plain), expected.map(plain), `${name} ${width}`);
      const heights = await cardHeights(run.page);
      assert.ok(Math.abs(heights[0] - heights[1]) <= 1, `${name} ${width}: the cards are of one height (${heights})`);
      await shot(run.page, name, width);
      await noSideways(run.page, `${name} ${width}`, '[role="dialog"]');
      await noDashStarts(run.page, '[role="dialog"] [data-testid="price-base-preview"] p');
      await run.page.close();
    }
  }
});

test("spec 85 the preview of the base of the pay: the REAL 503 with a code keeps «Повторить»; a refusal for a reason (422 with words) says the server's words with NO «Повторить»; the change is not offered in both", async () => {
  for (const [name, state, retry, words] of [
    ["503 db_timeout", { previewFails: () => true, previewFailure: () => ({ status: 503, json: { detail: { code: "db_timeout", message: "База данных не ответила вовремя. Повторите через минуту" } } }) }, 1, "Не удалось посчитать, что изменится. Без этого подтвердить нельзя."],
    ["422 words", { previewRefused: () => true }, 0, "Эту основу сейчас менять нельзя"],
  ]) {
    const run = await openSettings(state);
    await run.page.getByRole("button", { name: "Изменить: От какой цены считаем зарплату" }).click();
    const dialog = run.page.getByRole("dialog");
    await dialog.getByRole("radio", { name: /^От цены группы/ }).check();
    await dialog.locator('[data-testid="price-base-preview-failed"]').waitFor();
    assert.equal(plain(await dialog.locator('[data-testid="price-base-preview-failed"]').innerText()).replace(/\s*Повторить$/, ""), words, name);
    assert.equal(await dialog.locator('[data-testid="price-base-preview-retry"]').count(), retry, name);
    assert.equal(await dialog.getByRole("button", { name: "Изменить с 1 января" }).isDisabled(), true, name);
    await run.page.close();
  }
});

test("Э3: the preview that fails - an amber line with «Повторить», the change is NOT offered; the retry asks again and the lines come; a quick change of the card asks for the LAST card only", async () => {
  let failing = true;
  const state = { previewFails: () => failing };
  const run = await openSettings(state);
  await run.page.getByRole("button", { name: "Изменить: От какой цены считаем зарплату" }).click();
  const dialog = run.page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /^От цены группы/ }).check();
  await dialog.locator('[data-testid="price-base-preview-failed"]').waitFor();
  assert.equal(plain(await dialog.locator('[data-testid="price-base-preview-failed"]').innerText()), "Не удалось посчитать, что изменится. Без этого подтвердить нельзя. Повторить");
  assert.equal(await dialog.getByRole("button", { name: "Изменить с 1 января" }).isDisabled(), true, "no change without the block");
  await shot(run.page, "P2-preview-failed", 1280);
  failing = false;
  await dialog.locator('[data-testid="price-base-preview-retry"]').click();
  await dialog.locator('[data-testid="price-base-preview"]').waitFor();
  assert.equal(await dialog.getByRole("button", { name: "Изменить с 1 января" }).isEnabled(), true);
  assert.deepEqual(state.previews, ["group", "group"]);
  // back to the value in force: no block, the button off again
  await dialog.getByRole("radio", { name: /^От цены ученика/ }).check();
  await run.page.waitForFunction(() => !document.querySelector('[data-testid="price-base-preview"]'));
  assert.equal(await dialog.getByRole("button", { name: "Изменить с 1 января" }).isDisabled(), true);
  await run.page.close();
});

test("Э1 / Э3: while a change waits, the window starts on the waiting value; choosing the value in force shows «Смена с 1 января отменится.» and the button «Оставить как сейчас» withdraws it by DELETE (never by a PUT)", async () => {
  const state = { info: WAITING, deleteAnswer: INFO(), previewBy: { student: PREVIEW_CANCEL } };
  const run = await openSettings(state);
  await run.page.getByRole("button", { name: "Изменить: От какой цены считаем зарплату" }).click();
  const dialog = run.page.getByRole("dialog");
  assert.equal(await dialog.getByRole("radio", { name: /^От цены группы/ }).isChecked(), true, "the waiting value is the start");
  assert.equal(await dialog.getByRole("button", { name: "Изменить с 1 января" }).isDisabled(), true);
  assert.equal(plain(await dialog.locator('[data-testid="confirm-why"]').textContent()), "Выберите другой вариант");
  await dialog.getByRole("radio", { name: /^От цены ученика/ }).check();
  await dialog.locator('[data-testid="price-base-preview"]').waitFor();
  assert.deepEqual((await dialog.locator('[data-testid="price-base-preview"] p').allInnerTexts()).map(plain), ["Смена с 1 января отменится."]);
  const keep = dialog.getByRole("button", { name: "Оставить как сейчас" });
  await keep.click();
  await run.page.waitForFunction(() => !document.querySelector('[data-testid="price-base-pending"]'));
  assert.deepEqual([state.deletes, state.puts], [["from=2027-01"], []]);
  await run.page.close();
});

test("Э1: a stale write (409 `PAYROLL_PRICE_BASE_CHANGED`) - the window stays, shows the sentence of the server and takes the current state in; nothing closes silently; the second choice is made on the new state", async () => {
  const state = { putRefused: WAITING };
  const run = await openSettings(state);
  await run.page.getByRole("button", { name: "Изменить: От какой цены считаем зарплату" }).click();
  const dialog = run.page.getByRole("dialog");
  await dialog.getByRole("radio", { name: /^От цены группы/ }).check();
  await dialog.locator('[data-testid="price-base-preview"]').waitFor();
  await dialog.getByRole("button", { name: "Изменить с 1 января" }).click();
  await dialog.locator('[data-testid="price-base-window-error"]').waitFor();
  assert.equal(plain(await dialog.locator('[data-testid="price-base-window-error"]').textContent()), "Настройку уже изменили: проверьте, что выбрано сейчас", "visible at once, in the window (220)");
  assert.equal(await dialog.isVisible(), true, "the window did not close");
  assert.equal(plain(await run.page.locator('[data-testid="price-base-pending"] span').textContent()), "С 1 января: от цены группы", "the current state of the server is on the row behind the window");
  await run.page.close();
});

test("Э2: the window of the BASIS keeps its words and its testids; its cards are of ONE height as well (LESSONS 235) on 1280 and 375", async () => {
  for (const width of WIDTHS) {
    const state = {};
    const run = await openSettings(state, { width });
    await run.page.getByRole("button", { name: "Изменить: За что платим преподавателю" }).click();
    const dialog = run.page.getByRole("dialog", { name: "За что платим преподавателю?" });
    await dialog.waitFor();
    assert.equal(await dialog.locator('[data-testid="basis-card-paid"]').count(), 1);
    assert.equal(await dialog.locator('[data-testid="basis-example-held"]').count(), 1);
    assert.equal(await dialog.locator('[data-testid="price-base-intro"]').count(), 0, "the example line is the line of the price base only");
    const heights = await cardHeights(run.page);
    assert.equal(heights.length, 2);
    assert.ok(Math.abs(heights[0] - heights[1]) <= 1, `${width}: the cards of the basis are of one height (${heights})`);
    await run.page.close();
  }
});

// ═══════════════════════════════════════ Э4 (кадры P4, P4t): the sheet
const sheetOf = () => {
  const sheet = answer("held/sheet_get");
  // the real answer of the server (c8e4283): the basis words stay as they are, the whole header is `pay_header_words`, the hint of the price column is `price_header_hint`
  sheet.pay_basis_words = "за все проведённые уроки";
  sheet.price_base = "group";
  sheet.price_base_words = "процент от цены группы";
  sheet.pay_header_words = "за все проведённые уроки · процент от цены группы";
  sheet.price_header_hint = "Цена группы: на неё считается процент преподавателя. Что платит ученик, подписано под ценой.";
  const lines = sheet.lines.filter((line) => line.group_name === "Математика 7").slice(0, 4);
  lines[0].student_name = "Каримова Аля"; lines[0].monthly_fee = 450000; lines[0].price_source = "group"; lines[0].price_student_text = "ученик платит 360 000";
  lines[1].student_name = "Юсупов Тимур"; lines[1].monthly_fee = 450000; lines[1].price_source = "group"; lines[1].price_student_text = "учится бесплатно";
  lines[2].student_name = "Бекова Мадина"; lines[2].monthly_fee = 450000; lines[2].price_source = "group"; lines[2].price_student_text = "цена ученика: у группы цена не задана"; lines[2].group_price_missing = true;
  // a student with no price of his own: his price is the price of the group - the server sends NO line for him (it is there only when it differs from the price of the group)
  lines[3].student_name = "Назарова Дина"; lines[3].monthly_fee = 450000; lines[3].price_source = "group"; lines[3].price_student_text = null;
  for (const line of lines) line.display_id = "S-0142";
  sheet.lines = lines;
  sheet.groups = (sheet.groups ?? []).filter((group) => (group.name ?? group.group_name) === "Математика 7");
  return sheet;
};
for (const width of WIDTHS) {
  test(`Э4 (${width}): the sheet in the mode «от цены группы» - the head says the mode in the server's words, the quiet line of the server under the price («ученик платит 360 000», «учится бесплатно», none for the student with no own price), the rows of the table are of ONE height`, async () => {
    const sheet = sheetOf();
    const state = { mode: "held" };
    const server = payrollServer(state, (request) => (/^\/auth\/org\/payroll\/sheets\/[^/]+$/.test(request.path) && request.method === "GET" ? { json: sheet } : null));
    const run = await openPage(browser, "payroll-basis.entry.tsx", server, { width, height: width === 375 ? 812 : 900, today: "2027-02-03" });
    await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["sheetPage", OWNER, { search: "", sheetId: sheet.id }]);
    await run.page.waitForSelector('[data-testid="payroll-basis-words"]');
    // pack 4 (LESSONS 146): the first line «Ведомость за <месяц> · <состояние месяца>» is as it was before release 2; the basis and «от какой цены» are a quiet second line of the server's words
    assert.equal(plain(await run.page.textContent('[data-testid="payroll-basis-words"]')), "за все проведённые уроки · процент от цены группы");
    const head = await run.page.evaluate(() => { const ps = [...document.querySelectorAll("header p")]; return ps.slice(0, 2).map((p) => ({ text: p.textContent, fs: parseFloat(getComputedStyle(p).fontSize), testid: p.getAttribute("data-testid") })); });
    assert.ok(/^Ведомость за /.test(plain(head[0].text)) && !/процент от цены группы|проведённые уроки/.test(head[0].text), `the first line does not carry the basis: ${head[0].text}`);
    assert.equal(head[1].testid, "payroll-basis-words", "the basis is the second line");
    const quiet = (await run.page.locator('[data-testid="price-student-text"]').allInnerTexts()).map(plain);
    assert.deepEqual([...new Set(quiet)].sort(), ["ученик платит 360 000", "учится бесплатно", "цена ученика: у группы цена не задана"].sort(), "the words of the server under the price; no words «цена группы» in the cell");
    assert.ok(!/процент от цены группы/.test(await run.page.locator("table").first().textContent()), "the mode is named in the head, not in the cell");
    assert.equal(await run.page.locator('[data-testid="price-student-text"]:visible').count(), 3, "the line stands under the price of each of the three students (the server sends it only when it has something to say)");
    // the rows are of one height: the quiet line is as high as the line of the code of the student under the name
    const heights = await run.page.evaluate(() => [...document.querySelectorAll("table tbody tr")].slice(0, 4).map((row) => Math.round(row.getBoundingClientRect().height * 10) / 10));
    assert.equal(heights.length, 4);
    // a table (1280, 1024): the quiet line is as high as the line of the code under the name - the rows are of ONE height; a phone has the price under the name as one more line - the row with the line is a line taller (≤ 16 px)
    // the row of «Назарова» has no line: in a table it keeps the height of the others (the line is as high as the line of the code), on a phone it is shorter by that line - the rows WITH the line are compared
    const withLine = width >= 768 ? heights : heights.filter((_, index) => index !== 2);
    assert.ok(Math.max(...withLine) - Math.min(...withLine) <= (width >= 768 ? 1 : 16), `the rows of the table (${width}) are of one height (${heights})`);
    // LESSONS 235: the quiet line stands on the same right edge as the number of the price (a table: right-aligned money); the fourth row has no line and shows only the price
    const edges = await run.page.evaluate(() => [...document.querySelectorAll("table tbody tr")].slice(0, 4).map((row) => {
      const note = [...row.querySelectorAll('[data-testid="price-student-text"]')].find((el) => el.getClientRects().length > 0) ?? null;   // the phone copy under the name is hidden from 640 px
      const cell = note ? note.parentElement : null;
      const number = cell ? [...cell.children].find((el) => el !== note && /\d/.test(el.textContent)) : null;
      const right = (el) => { const range = document.createRange(); range.selectNodeContents(el); const boxes = [...range.getClientRects()]; return Math.max(...boxes.map((box) => box.right)); };
      return note && number ? { note: right(note), number: right(number) } : null;
    }));
    if (width >= 768) {
      assert.deepEqual(edges.map((item) => item !== null), [true, true, false, true], "the rows go by surname: Бекова, Каримова, Назарова (no line), Юсупов");
      for (const item of edges.filter(Boolean)) assert.ok(Math.abs(item.note - item.number) <= 1.5, `the right edge of the line (${item.note}) is the edge of the number (${item.number})`);
    }
    // the «индивидуальная» tag is the server's to put out: the screen draws nothing of its own in the mode
    assert.equal(await run.page.getByText("индивидуальная", { exact: true }).count(), 0);
    await shot(run.page, "P4-sheet", width);
    await shot(run.page, "P4-sheet-table", width, "table");
    await noDashStarts(run.page, '[data-testid="payroll-basis-words"], [data-testid="price-student-text"]');
    await noSideways(run.page, `sheet ${width}`, "main");
    assert.ok(noise(run.errors).length === 0, run.errors.join("|"));
    await run.page.close();
  });
}

test("Э4: the hint of the header of the price column is the server's words of the mode of the sheet when it sends them; without them the static hint stays", async () => {
  for (const [hint, expected] of [["Цена группы: на неё считается процент преподавателя. Что платит ученик, подписано под ценой.", "Цена группы: на неё считается процент преподавателя. Что платит ученик, подписано под ценой."], [undefined, null]]) {
    const sheet = sheetOf();
    if (hint) sheet.price_header_hint = hint; else delete sheet.price_header_hint;
    const state = { mode: "held" };
    const server = payrollServer(state, (request) => (/^\/auth\/org\/payroll\/sheets\/[^/]+$/.test(request.path) && request.method === "GET" ? { json: sheet } : null));
    const run = await openPage(browser, "payroll-basis.entry.tsx", server, { width: 1280, height: 900, today: "2027-02-03" });
    await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["sheetPage", OWNER, { search: "", sheetId: sheet.id }]);
    await run.page.waitForSelector("table");
    const header = run.page.locator('th[aria-label="Цена в месяц"] [data-hint], th[aria-label="Цена в месяц"] button, th[aria-label="Цена в месяц"] span').first();
    await header.hover();
    await run.page.waitForTimeout(300);
    const shown = plain(await run.page.locator('[role="tooltip"]').first().textContent().catch(() => ""));
    if (expected) assert.equal(shown, plain(expected)); else assert.match(shown, /Цена ученика на день каждого урока/);
    await run.page.close();
  }
});

// ═══════════════════════════════════════ Э5 (кадры P6, P6i): the quiet sentence under the sum in the two windows of the price
const TEXT_GROUP = "Зарплата преподавателя считается от цены группы — индивидуальная цена её не меняет.";
const TEXT_STUDENT = "Зарплата преподавателя считается от цены ученика — за этого ученика она изменится.";
const GROUP_WINDOW_TEXTS = {
  student: "Зарплата преподавателя считается от цены ученика — она изменится за учеников без индивидуальной цены.",
  group: "Зарплата преподавателя считается от цены группы — она изменится за всех учеников группы, в том числе с индивидуальной ценой.",
};
const priceImpact = { students_following: 3, students_with_override: 0, stale_payroll_sheets: 0, stale_sheets: [], money: null, warnings: [], correction: null };
for (const width of WIDTHS) {
  test(`Э5 (${width}, кадры P6, P6i): the window of the individual price - ONE quiet sentence of the server under the sum, recounted when the day «Действует с» changes; the same place and look in the window of the price of the group`, async () => {
    for (const [name, text, shotName] of [["group mode", TEXT_GROUP, "P6-override-group"], ["student mode", TEXT_STUDENT, "P6i-override-student"]]) {
      const sentences = { [TEXT_GROUP]: TEXT_GROUP, [TEXT_STUDENT]: TEXT_STUDENT };
      let asked = [];
      const run = await openPage(browser, "money-v.entry.tsx", (request) => {
        if (request.method === "PUT" && request.path === "/auth/org/memberships/m1/price-override" && /dry_run/.test(request.query)) {
          asked.push(request.body.valid_from);
          // a later day lands after the change of the rule: the sentence of the server follows the day (the pending change, spec С6)
          const pendingSentence = "До 1 января зарплата преподавателя считается от цены ученика, с 1 января — от цены группы.";
          return { json: { dry_run: true, impact: priceImpact, teacher_share: { text: request.body.valid_from >= "2027-01-01" ? pendingSentence : sentences[text] } } };
        }
        return null;
      }, { width, height: width === 375 ? 812 : 900, today: TODAY });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["assignOverride", OWNER, {}]);
      await run.page.waitForSelector("#membership-price-amount");
      assert.equal(await run.page.locator('[data-testid="teacher-share-text"]').count(), 0, `${name}: nothing before the sum is typed (nothing was asked)`);
      await run.page.fill("#membership-price-amount", "360 000");
      await run.page.fill("#membership-price-reason", "По договорённости с семьёй");
      await run.page.waitForSelector('[data-testid="teacher-share-text"]');
      assert.equal(plain(await run.page.textContent('[data-testid="teacher-share-text"]')), text, `${name}: the sentence of the server, no sums in it`);
      assert.ok(!/\d/.test(await run.page.textContent('[data-testid="teacher-share-text"]')), "no sums (151)");
      const [field, line, from] = [await rect(run.page, "#membership-price-amount"), await rect(run.page, '[data-testid="teacher-share-text"]'), await rect(run.page, "#membership-price-from")];
      assert.ok(line.top >= field.bottom && line.top - field.bottom < 14 && line.bottom <= from.top, `the line stands under the field of the sum, closer to it than to the next field (${JSON.stringify({ field, line, from })})`);
      await shot(run.page, shotName, width);
      await noSideways(run.page, `${name} ${width}`);
      // the day changes: the window asks again and the sentence follows it
      await run.page.fill("#membership-price-from", "05.01.2027");
      await run.page.keyboard.press("Tab");
      await run.page.waitForFunction(() => /1 января/.test(document.querySelector('[data-testid="teacher-share-text"]')?.textContent.replace(/\u00A0/g, " ") ?? ""));
      assert.equal(plain(await run.page.textContent('[data-testid="teacher-share-text"]')), "До 1 января зарплата преподавателя считается от цены ученика, с 1 января — от цены группы.", "кадры C6: while a change waits, the sentence names the rule before and after");
      assert.ok(asked.length >= 2, "the second ask for the new day");
      await noDashStarts(run.page, '[data-testid="teacher-share-text"]');
      const raw = await run.page.textContent('[data-testid="teacher-share-text"]');
      assert.ok(!/\d [а-яё%]/.test(raw) && !/ [—–]/.test(raw), `non-breaking spaces before a dash and between a number and its word: «${raw}»`);
      await run.page.close();
    }
  });
}

for (const width of WIDTHS) {
  test(`Э5 (${width}): the window of the price of the GROUP carries the same line in the same place; the four sentences of С6 are the server's`, async () => {
    for (const [mode, text] of Object.entries(GROUP_WINDOW_TEXTS)) {
      const run = await openPage(browser, "money-v.entry.tsx", (request) => (request.method === "PUT" && request.path === "/auth/org/groups/g1/price" && /dry_run/.test(request.query) ? { json: { dry_run: true, impact: priceImpact, teacher_share: { text } } } : null), { width, height: width === 375 ? 812 : 900, today: TODAY });
      await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["groupPrice", OWNER, {}]);
      await run.page.waitForSelector("#group-price-amount");
      await run.page.fill("#group-price-amount", "450 000");
      await run.page.waitForSelector('[data-testid="teacher-share-text"]');
      assert.equal(plain(await run.page.textContent('[data-testid="teacher-share-text"]')), text, mode);
      const [note, line] = [await rect(run.page, '[data-testid="group-price-now"]'), await rect(run.page, '[data-testid="teacher-share-text"]')];
      assert.ok(line.top >= note.bottom - 1 && line.top - note.bottom < 10, `${mode}: under the hint of the field of the sum (${note.bottom} / ${line.top})`);
      await shot(run.page, `P6-group-window-${mode}`, width);
      await noSideways(run.page, `group window ${mode} ${width}`);
      await run.page.close();
    }
  });
}

// ═══════════════════════════════════════ Э6 (кадр P5): «Моя зарплата» - the hint of «За ученика на уроке»
// The words are the sample of the final server (contract «Дополнение П5–П7», П7): `unit.hint` of a group - «от цены группы» / «от цены ученика»; the divisor is the real one (a non-breaking space before «уроков»).
// The screen prints the hint of the unit ONCE (the `rule_text` of the month is not printed beside it).
const UNIT_HINTS = [["от цены группы", "Цена группы за месяц ÷ 12\u00a0уроков × ваш процент"], ["от цены ученика", "Цена ученика за месяц ÷ 12\u00a0уроков × ваш процент"]];
for (const [mode, UNIT_HINT] of UNIT_HINTS) {
  test(`Э6 (кадр P5): the hint «?» of «За ученика на уроке — 18 750 сум» is \`unit.hint\` of the server (${mode}), once; the \`rule_text\` of the month does not stand beside it; no new block on the page`, async () => {
    const RULE = "Ваш процент от цены группы, делённый на 12 уроков. Индивидуальные цены учеников на эту сумму не влияют.";
    const profile = A.example();
    profile.rule_text = RULE;
    profile.groups[0].unit.hint = UNIT_HINT;
    for (const width of WIDTHS) {
      const run = await openPage(browser, "my-payroll.entry.tsx", A.myPayrollServer({ profiles: { "2026-11": profile } }), { width, height: width === 375 ? 812 : 900, today: A.TODAY });
      await run.page.evaluate(() => window.mount("month=2026-11", { role: "teacher", org_role: "teacher" }));
      await run.page.waitForSelector('[data-testid="my-profile-summary"]');
      const group = run.page.locator('[data-testid="my-group-row"], [data-testid="my-group"]').first();
      await group.click().catch(() => {});
      const hint = run.page.getByTestId(width === 375 ? "my-rule-hint-phone" : "my-rule-hint").first();
      await hint.waitFor({ state: "attached" });
      assert.equal(await run.page.getByTestId(width === 375 ? "my-rule-hint-phone" : "my-rule-hint").count(), 1, `${width}: ONE «?» in the opened group`);
      await hint.click({ trial: false }).catch(() => {});
      await run.page.waitForTimeout(200);
      const said = plain(await run.page.locator('[role="tooltip"], [data-testid="help-hint-text"]').first().textContent().catch(() => ""));
      assert.equal(said, plain(UNIT_HINT), `${width}: the text of the hint is the server's \`unit.hint\``);
      assert.ok(!said.includes("Индивидуальные цены"), `${width}: the \`rule_text\` of the month is not printed instead of / beside the hint of the unit`);
      assert.equal(await run.page.locator("body").evaluate((el, text) => (el.innerText.split(text).length - 1), RULE), 0, `${width}: the \`rule_text\` is not on the page twice either`);
      if (mode === "от цены группы") await shot(run.page, "P5-my-payroll-hint", width);
      await run.page.close();
    }
  });
}
