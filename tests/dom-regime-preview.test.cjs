// REGIME-PREVIEW (screens): the window «Изменить способ оплаты?» tells the OUTCOME of the switch - who, from which day, how much - by the frames of the approved mock
// (artifacts/design-regime-preview/frames: R2, R2a, R2b, R2q, R3, R4, R4a, R4b, R5, R6, R7, R8a-c, R9), in a real browser, on 1280 and 375.  The server is answered by the test; the numbers are the world of the mock.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const F = require("./helpers/regime-preview-fixture.cjs");

const root = path.join(__dirname, "..");
// the pictures of the frames: the folder of the pack when SHOTS is set (the lead and the critic look at them), nothing is written otherwise
const SHOTS = process.env.REGIME_SHOTS || "";
const WIDTHS = [[1280, 900], [375, 812]];
const NBSP = "\u00a0";
let browser;
test.before(async () => {
  const cacheDir = path.join(root, "..", "artifacts", "money1-stage", ".cache", "regime-preview");
  fs.mkdirSync(cacheDir, { recursive: true });
  const css = path.join(cacheDir, "tw-regime.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const plain = (text) => (text ?? "").replace(/\u2060/g, "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const isDry = (r) => /dry_run=(true|1)/.test(r.query);
const MODE = { period_mode: "calendar", billing_anchor: "fixed_day" };
const answerOf = (impact, extra = {}) => (r) => (r.method === "PUT" && r.path === "/auth/org/settings/payments" && isDry(r) ? { json: { dry_run: true, regime_impact: impact, ...extra } } : null);

async function open(impact, { width = 1280, height = 900, changes = MODE, answer, error, saving } = {}) {
  const ctx = await openPage(browser, "regime-preview.entry.tsx", answer ?? answerOf(impact), { width, height });
  await ctx.page.evaluate((p) => window.mount("dialog", { role: "owner", org_role: "owner" }, p), { changes, error, saving });
  await ctx.page.waitForSelector('[data-testid="regime-outcome"], [data-testid="regime-failed"], [data-testid="regime-skeleton"]');
  await ctx.page.waitForTimeout(450);     // the window fades in
  return ctx;
}
const text = async (page, selector) => plain(await page.locator(selector).first().textContent());
const raw = async (page, selector) => (await page.locator(selector).first().textContent()) ?? "";
async function shot(page, name, width) { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}${width === 375 ? "-375" : ""}.png`) }); }
async function noSideways(page, label) {
  const result = await page.evaluate(layoutProbe, '[role="dialog"]');
  assert.deepEqual(result.bad, [], `${label}: ${result.bad.join(" | ")}`);
  assert.ok(result.scroll <= 0, `${label}: the page scrolls sideways by ${result.scroll}`);
}
/** Amber is for ONE thing: the lesson that gets dearer.  Counts the elements of the window painted with a warning colour. */
const amberCount = (page) => page.evaluate(() => [...document.querySelectorAll('[role="dialog"] *')].filter((el) => /(^|\s)(text|bg|border)-(amber|warning|orange|yellow)/.test(el.getAttribute("class") || "")).length);
const FORBIDDEN = /за 30 дней|разниц|на 09\.01|полную цену|Что изменится/i;

test("R2 / R2_fold / R10a: the head is the server's sentence, one quiet line, sections by the day of the switch, three columns, names folded, nothing amber - on 1280 and 375", async () => {
  for (const [width, height] of WIDTHS) {
    const { page, errors } = await open(F.MAIN, { width, height });
    assert.equal(await text(page, '[role="dialog"] h2'), "Изменить способ оплаты?");
    assert.equal(await page.getByText("Идущий период ученика не меняется — новый способ начнётся со следующего.", { exact: true }).isVisible(), true);
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "Смена коснётся 15 учеников, 11.12–31.12. С 01.01.2027 все платят 1-го числа.");
    assert.equal(await text(page, '[data-testid="regime-basis"] > span:first-child'), "За неполный период — по доле уроков, в группах без расписания — по дням; цена урока прежняя");
    const sections = page.locator('[data-testid="regime-section"]');
    assert.equal(await sections.count(), 2);
    assert.equal(plain(await sections.nth(0).locator('[data-testid="regime-section-title"]').textContent()), "Переход 11.12 · 9 учеников");
    assert.match(plain(await sections.nth(0).textContent()), /начислят 11\.12, с каждого ученика/);
    assert.equal(plain(await sections.nth(1).locator('[data-testid="regime-section-title"]').textContent()), "Переход 25.12 · 2 ученика");
    const math = page.locator('[data-testid="regime-row"][data-group="g-m7"]').first();
    const row = plain(await math.textContent());
    assert.match(row, /Математика 7.*5 учеников/);
    assert.match(row, /700 000 сум.*11\.12–10\.01/);
    assert.match(row, /485 000 сум.*11\.12–31\.12 · 9 уроков из 13/);
    assert.ok(!/с 01\.01/.test(row), "the next period of the same sum is not repeated in the row");
    const rawRow = await math.textContent();
    assert.ok(rawRow.includes(`700${NBSP}000${NBSP}сум`) && rawRow.includes(`9${NBSP}уроков${NBSP}из${NBSP}13`), "numbers, «сум» and «9 уроков из 13» never break");
    const karimov = plain(await page.locator('[data-testid="regime-row"][data-group="g-k"]').textContent());
    assert.match(karimov, /474 000 сум.*11\.12–31\.12 · 21 день из 31/);
    // the names are NEVER shown before the press: a folded «Ученики» with an arrow, its name for a reader, its state
    for (const name of ["Азизов Хожиакбар", "Каримов Бобур", "Ахмедов Тимур"]) assert.equal(await page.getByText(name, { exact: true }).first().isVisible(), false, `${name} is hidden until «Ученики» is pressed`);
    const toggle = page.locator('summary[aria-label="Показать учеников группы Математика 7"]').first();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");
    assert.equal(plain(await toggle.textContent()), "Ученики");
    assert.equal(await page.locator('[data-testid="regime-names"]').count(), 4, "one fold per row of a group: Математика 7 ×2, Физика 9, Каримов");
    assert.equal(await text(page, '[data-testid="regime-special-title"]'), "Не по общему правилу · 4");
    assert.equal(await text(page, '[data-testid="regime-computed"]'), "Расчёт на 02.12 по расписанию на сегодня");
    const order = await page.evaluate(() => { const ids = [...document.querySelectorAll('[data-testid="regime-summary"],[data-testid="regime-basis"],[data-testid="regime-section"],[data-testid="regime-special-title"],[data-testid="regime-computed"]')].map((e) => e.getAttribute("data-testid")); return ids; });
    assert.deepEqual(order, ["regime-summary", "regime-basis", "regime-section", "regime-section", "regime-special-title", "regime-computed"], "the line of the day of the calculation is the LAST thing on the list");
    assert.equal(await amberCount(page), 0, "no amber in a switch that does not raise a price");
    assert.ok(!FORBIDDEN.test(plain(await page.locator('[role="dialog"]').textContent())), "no «за 30 дней», «разница», служебных дат");
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Изменить способ оплаты");
    await noSideways(page, `R2 ${width}`);
    if (width === 375) {
      // a row folds into a column: the captions «Без смены» / «После смены» stand over the values
      const cols = await math.evaluate((el) => { const q = (s) => [...el.querySelectorAll(s)].map((n) => n.getBoundingClientRect()); const cap = q('[data-col-caption]').filter((r) => r.width > 0); return cap.map((r) => Math.round(r.left)); });
      assert.ok(cols.length >= 2 && cols.every((left) => left === cols[0]), `on a phone the columns are one under another ${JSON.stringify(cols)}`);
      const chip = await page.locator('[data-testid="regime-special-row"]').first().evaluate((el) => { const c = el.querySelector('[data-kind="chip"]').getBoundingClientRect(); const t = el.querySelector('[data-testid="regime-special-text"]').getBoundingClientRect(); return t.top >= c.bottom - 1; });
      assert.ok(chip, "on a phone the chip of the reason is a line of its own above the text");
    }
    assert.deepEqual(errors, []);
    await shot(page, "R2", width);
    await page.close();
  }
});

test("R2a: one group opened - the full names, no sums repeated; pressing again folds them", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.MAIN, { width, height });
    const toggle = page.locator('summary[aria-label="Показать учеников группы Математика 7"]').first();
    await toggle.click();
    await page.waitForSelector('summary[aria-label="Показать учеников группы Математика 7"][aria-expanded="true"]');
    await page.waitForTimeout(350);      // the chevron turns (a transition): the probe reads the settled boxes
    const names = page.locator('[data-testid="regime-row"][data-group="g-m7"]').first().locator('[data-testid="regime-name"]');
    assert.deepEqual((await names.allTextContents()).map(plain), F.MATH);
    for (const n of await names.all()) assert.equal(await n.isVisible(), true);
    const list = plain(await page.locator('[data-testid="regime-names"]').first().textContent());
    assert.ok(!/сум/.test(list), "the list of names does not repeat the sums");
    await noSideways(page, `R2a ${width}`);
    await shot(page, "R2a", width);
    await toggle.click();
    await page.waitForSelector('summary[aria-label="Показать учеников группы Математика 7"][aria-expanded="false"]');
    assert.equal(await page.getByText("Азизов Хожиакбар", { exact: true }).first().isVisible(), false);
    await page.close();
  }
});

test("R2b: not by the general rule - the chip is the only carrier of the reason, the line has only numbers and dates", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.MAIN, { width, height });
    const rows = page.locator('[data-testid="regime-special-row"]');
    assert.equal(await rows.count(), 4);
    const byReason = async (reason) => plain(await page.locator(`[data-testid="regime-special-row"][data-reason="${reason}"]`).textContent());
    assert.match(await byReason("override_price"), /Мусаев Амир.*Математика 7.*Индивидуальная цена.*415 000 сум · 11\.12–31\.12 · 9 уроков из 13; с 01\.01 — 600 000 сум/);
    assert.match(await byReason("prepaid"), /Джалилова Мадина.*Предоплата вперёд.*485 000 сум · 11\.12–31\.12 · 9 уроков из 13\. Оплачено до 28\.02 вместо 10\.03, остаток 215 000 сум — в счёт марта/);
    assert.match(await byReason("pause"), /Ли Максим.*Пауза.*Переход 31\.12.*начислений за него не будет.*[сС] 01\.01 — 700 000 сум/);
    assert.match(await byReason("no_price"), /Саидов Алишер.*Подготовка к школе.*Нет цены.*Переход 11\.12\. Начислений нет, пока не задана цена/);
    const chips = (await page.locator('[data-testid="regime-special-row"] [data-kind="chip"]').allTextContents()).map(plain);
    assert.deepEqual(chips.sort(), ["Индивидуальная цена", "Нет цены", "Пауза", "Предоплата вперёд"]);
    assert.equal(await page.locator('[data-testid="regime-special-row"] [data-testid="regime-names"]').count(), 0, "a row of ONE student has no fold of names");
    assert.equal(await amberCount(page), 0);
    await noSideways(page, `R2b ${width}`);
    if (width === 1280) { await page.locator('[data-testid="regime-computed"]').scrollIntoViewIfNeeded(); await page.waitForTimeout(200); await shot(page, "R2b", width); }
    await page.close();
  }
});

test("R2q: the «?» holds the mechanism of two charges in a row (the words of the mock, the day from the server)", async () => {
  const { page } = await open(F.MAIN);
  const hint = page.locator('[data-testid="regime-basis-hint"]');
  assert.equal(await hint.count(), 1);
  await hint.locator('[role="button"]').focus();
  const bubble = plain(await page.locator('[role="tooltip"]').first().textContent());
  assert.equal(bubble, "В день перехода начислят за неполный период, 1-го числа — за первый полный месяц. У ученика два начисления подряд, но каждое — за свои уроки.");
  await shot(page, "R2q", 1280);
  await page.close();
});

test("R3: общий месяц с 1-го → с 15-го - the new day in the head, the cell «01.01–14.01 · 6 уроков из 13»; a next period of ANOTHER sum is said in the row, of the same sum is not", async () => {
  let ctx = await open(F.TO_15);
  assert.equal(await text(ctx.page, '[data-testid="regime-summary"]'), "Смена коснётся 5 учеников, 01.01. С 15.01.2027 все платят 15-го числа.");
  assert.equal(await text(ctx.page, '[data-testid="regime-basis"] > span:first-child'), "За неполный период — по доле уроков; цена урока прежняя");
  const row = plain(await ctx.page.locator('[data-testid="regime-row"]').first().textContent());
  assert.match(row, /700 000 сум.*01\.01–31\.01.*323 000 сум.*01\.01–14\.01 · 6 уроков из 13/);
  assert.ok(!/с 15\.01/.test(row));
  await shot(ctx.page, "R3", 1280);
  await ctx.page.close();
  ctx = await open(F.PRICE_RISES);
  const rises = plain(await ctx.page.locator('[data-testid="regime-row"]').first().textContent());
  assert.match(rises, /485 000 сум.*11\.12–31\.12 · 9 уроков из 13.*с 01\.01 — 800 000 сум/, "the price of the group rises on 01.01: the row says what the next period costs");
  assert.equal(await amberCount(ctx.page), 0, "a rise of the SUM of a period is not amber (only the price of a lesson is)");
  await ctx.page.close();
});

test("R4 / R4a / R4b: a package - no dates of periods; the lesson gets dearer (amber, only here) or cheaper (calm); a package in progress says «≈ с ДД.ММ» or «когда закончится»", async () => {
  for (const [width, height] of WIDTHS) {
    let { page } = await open(F.PACK12, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 12 } });
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "Смена коснётся 5 учеников, 11.12.");
    const verdict = page.locator('[data-testid="regime-verdict"]').first();
    assert.equal(plain(await verdict.locator('[data-testid="regime-verdict-title"]').textContent()), "Урок подорожает: ≈ 53 846 → 58 333 сум");
    assert.equal(plain(await verdict.locator('[data-testid="regime-verdict-delta"]').textContent()), "+4 487 сум, +8 %");
    assert.equal(await amberCount(page), 1, "amber is the delta of the price of a lesson - and nothing else");
    const row = plain(await page.locator('[data-testid="regime-row"]').first().textContent());
    assert.match(row, /Математика 7.*5 учеников.*Урок подорожает/);
    assert.match(row, /начнётся с первого урока после 10\.12/);
    assert.ok(!/\d\d\.\d\d–\d\d\.\d\d/.test(row), "a package has no dates of periods");
    assert.equal(await page.locator('[data-testid="regime-section-title"]').count(), 0, "a switch to packages is one line, not a section with a day");
    assert.equal(await page.locator('[data-testid="regime-computed"]').count(), 1);
    await noSideways(page, `R4 ${width}`);
    await shot(page, "R4", width);
    await page.close();
    ({ page } = await open(F.PACK8, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 8 } }));
    assert.equal(plain(await page.locator('[data-testid="regime-verdict-title"]').first().textContent()), "Урок подорожает: ≈ 53 846 → 87 500 сум");
    assert.equal(plain(await page.locator('[data-testid="regime-verdict-delta"]').first().textContent()), "+33 654 сум, +63 %");
    if (width === 1280) await shot(page, "R4a", width);
    await page.close();
    ({ page } = await open(F.PACK_CHEAPER, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 14 } }));
    assert.equal(plain(await page.locator('[data-testid="regime-verdict-title"]').first().textContent()), "Урок подешевеет: ≈ 53 846 → 50 000 сум");
    assert.equal(plain(await page.locator('[data-testid="regime-verdict-delta"]').first().textContent()), "−3 846 сум, −7 %");
    assert.equal(await amberCount(page), 0, "a cheaper lesson is not amber");
    await page.close();
    ({ page } = await open(F.ALL_PACKAGES, { width, height, changes: { period_mode: "lessons", lessons_per_payment: 12 } }));
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "У всех учеников идёт пакет — новый способ начнётся, когда он закончится");
    const running = page.locator('[data-testid="regime-special-row"][data-reason="package_running"]');
    assert.match(plain(await running.nth(0).textContent()), /Азизов Хожиакбар.*Пакет в работе.*≈ с 20\.12.*после последнего урока пакета по расписанию/);
    assert.match(plain(await running.nth(1).textContent()), /Джемилев Арслан.*Пакет в работе.*когда закончится пакет/);
    assert.equal(await page.locator('[data-testid="regime-computed"]').count(), 0, "no sums in the window - no line of the day of the calculation");
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false, "the confirmation is available");
    await noSideways(page, `R4b ${width}`);
    if (width === 1280) await shot(page, "R4b", width);
    await page.close();
  }
});

test("R5: today's saving is returned - the question, the server's sentence, «Оставить смену» / «Вернуть прежний способ», nothing else", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.CANCEL, { width, height });
    assert.equal(await text(page, '[role="dialog"] h2'), "Вернуть прежний способ оплаты?");
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "Смена, сохранённая сегодня, отменяется — ни у кого ничего не изменится");
    assert.equal(await text(page, '[data-testid="confirm-cancel"]'), "Оставить смену");
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Вернуть прежний способ");
    assert.equal(await page.locator('[data-testid="regime-section"], [data-testid="regime-special-title"], [data-testid="regime-computed"], [data-testid="regime-basis"]').count(), 0);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    await noSideways(page, `R5 ${width}`);
    await shot(page, "R5", width);
    await page.click('[data-testid="regime-confirm"]');
    assert.deepEqual(await page.evaluate(() => window.__log), ["confirm"]);
    await page.close();
  }
});

test("R6 / replaced today: the students on the new way already, the way saved today that is replaced, a student who came today (the period begun today is recounted)", async () => {
  let { page } = await open(F.ALREADY);
  assert.match(await text(page, '[data-testid="regime-already-new"]'), /У 6 учеников новый способ уже действует — для них это новый переход/);
  assert.equal(await page.locator('[data-testid="regime-section"]').count(), 1);
  await shot(page, "R6", 1280);
  await page.close();
  ({ page } = await open(F.REPLACES));
  assert.equal(await text(page, '[data-testid="regime-replaces"]'), "Сегодня уже сохранена смена на общий месяц с 15-го числа — она будет заменена");
  await page.close();
  ({ page } = await open(F.JOINED_TODAY));
  assert.match(await text(page, '[data-testid="regime-special-row"][data-reason="joined_today"]'), /Новиков Тимур.*Пришёл сегодня.*Период, начатый сегодня, будет пересчитан: 560 000 сум → 700 000 сум/);
  await page.close();
});

test("a calm answer: nobody changes / the centre is empty / the sums are the same - its own words, the confirmation stays available, no list", async () => {
  for (const [impact, words] of [[F.NOBODY, "Способ оплаты не изменит деньги ни у одного ученика"], [F.EMPTY_CENTRE, "В центре ещё нет учеников и оплат — способ оплаты действует с начала учёта"]]) {
    const { page } = await open(impact);
    assert.equal(await text(page, '[data-testid="regime-summary"]'), words);
    assert.equal(await page.locator('[data-testid="regime-section"], [data-testid="regime-special-title"], [data-testid="regime-computed"]').count(), 0);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    await page.close();
  }
  const { page } = await open(F.UNCHANGED);
  assert.equal(await text(page, '[data-testid="regime-unchanged"]'), "У 3 учеников суммы и дни начисления те же");
  await page.close();
});

test("R7: 420 students - the groups of a day beyond the 12th fold, the special students go by reason with ALL their names behind «Показать N учеников»; the window does not become a sheet", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await open(F.big(), { width, height });
    assert.equal(await text(page, '[data-testid="regime-summary"]'), "Смена коснётся 420 учеников, 11.12–18.12. С 01.01.2027 все платят 1-го числа.");
    const titles = (await page.locator('[data-testid="regime-section-title"]').allTextContents()).map(plain);
    assert.equal(titles.length, 2);
    assert.match(titles[0], /^Переход 11\.12 · 344 ученика$/);
    // the second day has 15 groups: 12 are drawn, 3 are behind «Ещё 3 группы»
    const second = page.locator('[data-testid="regime-section"]').nth(1);
    assert.equal(await second.locator('[data-testid="regime-row"]:visible').count(), 12);
    assert.equal(plain(await second.locator('[data-testid="regime-more-groups"] > details > summary').textContent()), "Ещё 3 группы");
    assert.equal(await text(page, '[data-testid="regime-special-title"]'), "Не по общему правилу · 37");
    const groups = page.locator('[data-testid="regime-special-group"]');
    assert.deepEqual(await groups.evaluateAll((els) => els.map((e) => e.getAttribute("data-reason"))), ["no_price", "pause", "prepaid", "override_price"], "the order of the reasons is the server's");
    const first = groups.nth(2);
    assert.match(plain(await first.textContent()), /12 учеников.*Предоплата вперёд/);
    assert.equal(await page.getByText("pre01 Особый", { exact: true }).first().isVisible(), false);
    assert.match(plain(await groups.first().textContent()), /6 учеников.*Нет цены/);
    if (width === 1280) { await page.locator('[data-testid="regime-special-title"]').scrollIntoViewIfNeeded(); await page.evaluate(() => document.querySelector('[data-testid="regime-special-title"]').scrollIntoView({ block: "start" })); await page.waitForTimeout(200); await shot(page, "R7", width); }
    await first.locator("summary").click();
    assert.equal(plain(await first.locator("summary").textContent()), "Показать 12 учеников");
    assert.equal(await first.locator('[data-testid="regime-special-row"]').count(), 12, "ALL the students of the reason are in the list - none is left to the journal");
    assert.ok(!/остальные — в журнале/i.test(plain(await page.locator('[role="dialog"]').textContent())));
    await noSideways(page, `R7 ${width}`);
    if (width === 1280) { await page.locator('[data-testid="regime-computed"]').scrollIntoViewIfNeeded(); await page.waitForTimeout(200); await shot(page, "R7-open", width); }
    await page.close();
  }
});

test("R8a / R8b: the calculation runs - a skeleton and a locked button that says why; it failed - «Не удалось посчитать», «Повторить», the confirmation locked, visible without a press", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const slow = async (r) => { if (r.method === "PUT" && isDry(r)) { await gate; return { json: { dry_run: true, regime_impact: F.MAIN } }; } return null; };
  let { page } = await open(null, { answer: slow });
  assert.equal(await page.locator('[data-testid="regime-skeleton"]').count(), 1);
  assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), true);
  assert.match(await text(page, '[data-testid="regime-why"]'), /Кнопка включится, когда будет посчитано/);
  await shot(page, "R8a", 1280);
  release();
  await page.waitForSelector('[data-testid="regime-outcome"]');
  assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
  await page.close();

  for (const [width, height] of WIDTHS) {
    let fail = true;
    const flaky = (r) => (r.method === "PUT" && isDry(r) ? (fail ? { status: 500, json: { detail: { message: "boom" } } } : { json: { dry_run: true, regime_impact: F.MAIN } }) : null);
    ({ page } = await open(null, { width, height, answer: flaky }));
    const failed = page.locator('[data-testid="regime-failed"]');
    assert.equal(await failed.getAttribute("role"), "alert");
    assert.equal(await failed.isVisible(), true);
    const words = plain(await failed.textContent());
    assert.match(words, /Не удалось посчитать/);
    assert.match(words, /Сохранять без расчёта нельзя — настройки не изменены/);
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), true);
    assert.equal(await page.locator('[data-testid="regime-failed"] [data-testid="regime-retry"]').textContent().then(plain), "Повторить");
    assert.equal(await page.locator('[data-testid="regime-failed"] [data-testid="regime-failed"]').count(), 0, "the red block is not inside a second frame");
    await noSideways(page, `R8b ${width}`);
    await shot(page, "R8b", width);
    fail = false;
    await page.click('[data-testid="regime-retry"]');
    await page.waitForSelector('[data-testid="regime-outcome"]');
    assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
    await page.close();
  }
});

test("R8c: the saving is refused - the server's words at the TOP and visible at once, the old calculation is muted, the main button is «Пересчитать» and asks again; the new calculation brings the normal button back", async () => {
  for (const [width, height] of WIDTHS) {
    const { page, calls } = await open(F.MAIN, { width, height, error: "Настройки оплат уже изменил другой пользователь" });
    const err = page.locator('[data-testid="regime-save-error"]');
    assert.equal(await err.getAttribute("role"), "alert");
    assert.equal(await err.isVisible(), true, "visible without a press or a scroll");
    assert.match(plain(await err.textContent()), /Не сохранено.*Настройки оплат уже изменил другой пользователь/);
    const box = await err.boundingBox();
    const dialog = await page.locator('[role="dialog"]').boundingBox();
    assert.ok(box.y >= dialog.y && box.y + box.height <= dialog.y + dialog.height, "inside the window on the screen");
    const above = await page.evaluate(() => { const e = document.querySelector('[data-testid="regime-save-error"]'); const o = document.querySelector('[data-testid="regime-outcome"]'); return e.getBoundingClientRect().bottom <= o.getBoundingClientRect().top + 1; });
    assert.ok(above, "the refusal stands over the calculation");
    assert.equal(await page.locator('[data-testid="regime-outcome"]').getAttribute("data-stale"), "true");
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Пересчитать");
    const before = calls.filter((c) => isDry(c)).length;
    await noSideways(page, `R8c ${width}`);
    await shot(page, "R8c", width);
    await page.click('[data-testid="regime-confirm"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="regime-save-error"]'));
    await page.waitForSelector('[data-testid="regime-outcome"]:not([data-stale="true"])');
    assert.equal(calls.filter((c) => isDry(c)).length, before + 1, "«Пересчитать» asks the server again");
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Изменить способ оплаты");
    assert.deepEqual(await page.evaluate(() => window.__log), [], "«Пересчитать» does not save");
    await page.close();
  }
});

test("R9 (journal): a NEW record is drawn by the same component and the same grid as the window, with the sentence of the server over it; an OLD record keeps its old look", async () => {
  const server = (r) => (r.path === "/auth/org/settings/payments/history" ? { json: F.journal() } : null);
  for (const [width, height] of WIDTHS) {
    const { page } = await openPage(browser, "regime-preview.entry.tsx", server, { width, height });
    await page.evaluate(() => window.mount("history", { role: "owner", org_role: "owner" }, {}));
    await page.click('button:has-text("Журнал настроек оплат")');
    await page.waitForSelector('[data-testid="history-entry"]');
    const entries = page.locator('[data-testid="history-entry"]');
    const fresh = entries.nth(0);
    assert.equal(await fresh.locator('[data-testid="regime-outcome"]').count(), 1, "the new record carries the shared outcome");
    assert.match(plain(await fresh.locator('[data-testid="regime-section-title"]').first().textContent()), /^Переход 11\.12 · 4 ученика$/);
    assert.match(plain(await fresh.textContent()), /Смена коснётся 9 учеников, 11\.12–31\.12\. С 01\.01\.2027 все платят 1-го числа\./);
    assert.equal(plain((await fresh.textContent()).match(/Смена коснётся/g).length.toString()), "1", "the sentence of the server is said once");
    assert.match(plain(await fresh.locator('[data-testid="regime-row"]').first().textContent()), /700 000 сум.*485 000 сум.*9 уроков из 13/);
    assert.equal(await fresh.locator('[data-testid="regime-special-title"]').count(), 1);
    assert.equal(await fresh.locator('[data-testid="regime-computed"]').count(), 1);
    assert.equal(await fresh.locator('summary[aria-label^="Показать учеников группы"]').count() > 0, true, "the names are behind the fold in the journal too");
    assert.equal(await fresh.getByText("Каримова Алия", { exact: true }).first().isVisible(), false);
    const old = entries.nth(1);
    assert.equal(await old.locator('[data-testid="regime-outcome"]').count(), 0);
    assert.match(plain(await old.textContent()), /Пакет уроков.*Подробнее/);
    assert.ok(!/(?:^|\s)·\s*:\s*;/.test(plain(await fresh.textContent())), "no chains of «·», «:» and «;»");
    await noSideways(page, `journal ${width}`);
    await shot(page, "R9-journal", width);
    await page.close();
  }
});

test("R9 (journal, return): the record of a returned way is ONE line - no grid, no chips", async () => {
  const entry = { id: "c1", at: "2026-12-02T09:00:00.000000", actor_id: "u", actor_name: "Owner Иван", action: "billing_regime_changed", kind: "cancel", text: "Смена способа оплаты, сохранённая сегодня, отменена",
    details: { kind: "cancel", ...F.CANCEL } };
  const { page } = await openPage(browser, "regime-preview.entry.tsx", (r) => (r.path === "/auth/org/settings/payments/history" ? { json: { items: [entry] } } : null), { width: 375, height: 812 });
  await page.evaluate(() => window.mount("history", { role: "owner", org_role: "owner" }, {}));
  await page.click('button:has-text("Журнал настроек оплат")');
  await page.waitForSelector('[data-testid="history-entry"]');
  assert.match(plain(await page.locator('[data-testid="history-entry"]').textContent()), /Смена способа оплаты, сохранённая сегодня, отменена/);
  assert.equal(await page.locator('[data-testid="regime-outcome"]').count(), 0);
  await page.close();
});

test("the window keeps the line of the start of the accounting when that changes too, and says nothing about debt when it does not", async () => {
  const zero = { memberships_with_new_debt: 0, debt_delta: 0, memberships_with_changed_advance: 0, advance_delta: 0 };
  let { page } = await open(F.MAIN, { answer: answerOf(F.MAIN, { impact: { memberships_with_new_debt: 2, debt_delta: 140000, memberships_with_changed_advance: 0, advance_delta: 0 } }) });
  assert.match(await text(page, '[data-testid="regime-start-impact"]'), /Долг изменится у 2 учеников: \+140 000 сум/);
  await page.close();
  ({ page } = await open(F.MAIN, { answer: answerOf(F.MAIN, { impact: zero }) }));
  assert.equal(await page.locator('[data-testid="regime-start-impact"]').count(), 0, "no line «Долг и аванс ни у кого не изменятся» under a switch that has no sums of debt");
  await page.close();
});

test("R9 (page): the saving carries the day of the calculation the owner looked at; a stale calculation is refused in the window («Пересчитать»); the saved change is announced where the owner looks", async () => {
  for (const [width, height] of WIDTHS) {
    let stale = true;
    const current = { period_mode: "calendar", billing_anchor: "payment_date", billing_day: 1, lessons_per_payment: 12 };
    const server = (r) => {
      if (r.path !== "/auth/org/settings/payments") return null;
      if (r.method === "GET") return { json: current };
      if (isDry(r)) return { json: { dry_run: true, regime_impact: F.MAIN } };
      if (stale) { stale = false; return { status: 409, json: { detail: { code: "REGIME_PREVIEW_STALE", message: "Расчёт устарел — пересчитайте." } } }; }
      return { json: { ...current, billing_anchor: "fixed_day" } };
    };
    const { page, calls } = await openPage(browser, "regime-preview.entry.tsx", server, { width, height });
    await page.evaluate(() => window.mount("settings", { role: "owner", org_role: "owner" }, {}));
    await page.getByText("Общий месяц для всех", { exact: false }).first().click();
    await page.locator('button:has-text("Сохранить")').first().click();
    await page.waitForSelector('[data-testid="regime-outcome"]');
    await page.click('[data-testid="regime-confirm"]');
    // the first saving is refused as stale: the words of the server over the muted calculation, at once
    await page.waitForSelector('[data-testid="regime-save-error"]');
    assert.match(plain(await page.locator('[data-testid="regime-save-error"]').textContent()), /Расчёт устарел — пересчитайте\./);
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Пересчитать");
    const puts = () => calls.filter((c) => c.method === "PUT" && !isDry(c));
    assert.equal(puts()[0].body.preview_computed_on, "2026-12-02", "the day of the calculation goes with the saving");
    await page.click('[data-testid="regime-confirm"]');
    await page.waitForSelector('[data-testid="regime-outcome"]:not([data-stale="true"])');
    assert.equal(await text(page, '[data-testid="regime-confirm"]'), "Изменить способ оплаты");
    await page.click('[data-testid="regime-confirm"]');
    await page.waitForSelector('[data-testid="regime-saved"]');
    const saved = page.locator('[data-testid="regime-saved"]');
    assert.equal(await saved.getAttribute("role"), "status");
    assert.equal(plain(await saved.textContent()), "Способ оплаты изменён");
    assert.equal(await saved.isVisible(), true);
    assert.equal(puts().length, 2);
    assert.equal(puts()[1].body.preview_computed_on, "2026-12-02");
    await page.close();
  }
});

test("the window is the standard one: only components and tokens of the design system, the names of the old model are gone", async () => {
  const dialog = fs.readFileSync(path.join(root, "src/components/settings/regime-change-dialog.tsx"), "utf8");
  assert.ok(!/WhatIfBody|normalizeWhatIf|regimeImpactLines|EFFECTS_TITLE/.test(dialog), "the old body of the window is gone");
  const whatif = fs.readFileSync(path.join(root, "src/lib/whatif.ts"), "utf8");
  assert.ok(!/horizonDays|charged_before|chargedBeforeTotal|Начислено за/.test(whatif), "no branch of the billing mode in whatif.ts");
});
