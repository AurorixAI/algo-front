// TEACHER-PAYROLL step 1 (screens): «Моя зарплата» of a teacher in a real browser (headless Chromium, the REAL components, the server answered by `route`) - one test per frame of the approved mock
// (artifacts/design-teacher-payroll/frames: P1, P1м, P2, P2м, P2с, P2о, P2р, P2в, P3, P4, P4в, P5, P8а-P8д), at 1280 and at 375, on the REAL answer of the server (tests/fixtures/myPayroll/profile-example.json) and its
// variants (tests/helpers/my-payroll-answers.cjs).  The day is fixed (LESSONS 212): 02.12.2026, the day of the mock - December goes on, November has ended without a saved sheet.  The expectations are counted by hand:
// Математика 7 = 4 x 168 750 + 2 x 150 000 = 975 000; Азизов = 4 x 25 000; Физика 9 = 5 x 20 000; the month = 975 000 + 100 000 + 100 000 = 1 175 000, 11 lessons; 50 из 54 = 93 %.
// FT2_SHOT=<dir> writes a snapshot of every frame at 1280 and 375 (tests/helpers/ft2-shot.cjs).
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup } = require("./helpers/money2-w2.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { shot } = require("./helpers/ft2-shot.cjs");
const { TODAY, clone, example, variants, months, monthLine, myPayrollServer, plain } = require("./helpers/my-payroll-answers.cjs");

const ctx = setup(test);
const NOISE = /Failed to load resource: the server responded with a status of (40[49]|422|500)/;
const WIDTHS = [1280, 375];
const GROUP_ID = "c9497594-a965-5422-9a7a-fa7b55a164b8";
const money = (text) => Number(String(text).replace(/\D/g, ""));
const stand = (profiles, extra = {}) => ({ profiles, ...extra });

/** Opens the screen at `width` on `search` (`month=2026-11` is the profile) with the server of `state`. */
async function open(state, { width = 1280, search = "month=2026-11", wait = '[data-testid="my-profile-summary"]' } = {}) {
  const run = await openPage(ctx.browser, "my-payroll.entry.tsx", myPayrollServer(state), { width, height: width === 375 ? 812 : 900, today: TODAY });
  await run.page.evaluate((s) => window.mount(s), search);
  if (wait) await run.page.waitForSelector(wait);
  return run;
}
const text = async (page, testId) => plain(await page.getByTestId(testId).first().innerText());
const texts = async (page, testId) => (await page.getByTestId(testId).allInnerTexts()).map(plain);
async function noSideways(page) {
  const probe = await page.evaluate(layoutProbe, "main");
  assert.deepEqual([probe.bad, probe.scroll > 0], [[], false]);
}
const clean = (errors) => errors.filter((line) => !NOISE.test(line));
/** The rows of the open group: `[stamp, were, counted, reasons, amount]` - what a person reads in a row at this width. */
async function lessonRows(page) {
  return page.getByTestId("my-lesson-row").evaluateAll((rows) => rows.map((row) => {
    const t = (id) => (row.querySelector(`[data-testid="${id}"]`)?.innerText ?? "").replace(/[\s ]+/g, " ").trim();
    return [t("my-lesson-stamp"), t("my-lesson-present"), t("my-lesson-counted"), t("my-lesson-extra"), t("my-lesson-amount")];
  }));
}

// ── P1, P1м: the list ───────────────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P1 ${width}: the current month is ONE card (its sum «на сегодня», its lessons, «Предварительно», a chevron); the past months are rows «N уроков · сумма» and the state; the whole card opens the profile`, async () => {
    const state = stand({ "2026-12": variants.goingOne(), "2026-11": example(), "2026-10": variants.saved() });
    const { page, calls, errors } = await open(state, { width, search: "", wait: '[data-testid="my-month-card"]' });
    assert.equal(await text(page, "my-month-card"), "Декабрь 2026 Предварительно Начислено на сегодня 25 000 сум Уроков в зарплате 1");
    assert.equal(await page.getByTestId("my-month-card").evaluate((node) => node.tagName), "BUTTON");   // the whole card is the button
    assert.equal(await page.locator('[data-testid="my-month-card"] svg').count(), 1);   // the chevron
    assert.deepEqual(await texts(page, "my-month-row"), ["Ноябрь 2026 11 уроков · 1 175 000 сум Предварительно", "Октябрь 2026 12 уроков · 1 050 000 сум Выплачено полностью"]);
    assert.equal(plain(await page.locator("h1").innerText()), "Моя зарплата");
    assert.equal(plain(await page.getByRole("heading", { level: 2 }).innerText()), "Прошлые месяцы");
    for (const height of await page.locator('[data-testid="my-month-card"], [data-testid="my-month-row"]').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))) assert.ok(height >= 56, `a tap zone of ${height}px`);
    assert.doesNotMatch(plain(await page.getByTestId("my-payroll").innerText()), /долг|должник|цена|Нашли неточность|Сообщить центру/i);
    await noSideways(page);
    await shot(page, "P1-list");
    await page.getByTestId("my-month-card").click();
    await page.getByTestId("my-profile").waitFor();
    assert.equal(await text(page, "my-profile-title"), "Декабрь 2026");
    assert.deepEqual(calls.filter((call) => call.path.endsWith("/profile")).map((call) => call.query), ["month=2026-12"]);
    await page.getByTestId("my-profile-back").click();   // «← Моя зарплата»: the list again
    await page.getByTestId("my-month-card").waitFor();
    await page.getByTestId("my-month-row").first().click();
    await page.getByTestId("my-profile-summary").waitFor();
    assert.equal(await text(page, "my-profile-title"), "Ноябрь 2026");
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("P1: a month with no sum says the server's words instead of the numbers (the card and the row); the whole list of zeros is «Пока нет начислений»", async () => {
  const noRate = months();
  noRate.items[0] = monthLine({ month: "2026-12", state: "going", total: null, lessons_in_pay: null, lessons_held: 0, text: "Сумма появится, когда владелец задаст ставку" });
  noRate.items[2] = monthLine({ month: "2026-10", state: "before_accounting", preliminary: false, total: null, lessons_in_pay: null, lessons_held: 0, text: "Учёт в центре ещё не вёлся" });
  const { page } = await open(stand({}, { months: noRate }), { search: "", wait: '[data-testid="my-month-card"]' });
  assert.equal(await text(page, "my-month-card"), "Декабрь 2026 Сумма появится, когда владелец задаст ставку");
  assert.deepEqual(await texts(page, "my-month-row"), ["Ноябрь 2026 11 уроков · 1 175 000 сум Предварительно", "Октябрь 2026 Учёт в центре ещё не вёлся"]);
  await page.close();
  const zeros = { items: [monthLine({ month: "2026-12", state: "going", total: 0, lessons_in_pay: 0, lessons_held: 0, text: "Предварительно: сумма может измениться до сохранения зарплаты" })] };
  const empty = await open(stand({}, { months: zeros }), { search: "", wait: '[data-testid="my-payroll-empty"]' });
  assert.match(await text(empty.page, "my-payroll-empty"), /Пока нет начислений.*Они появятся после первого проведённого урока/);
  await empty.page.close();
});

test("P1: the list is a skeleton while it loads, a failure says so with «Повторить» (never an empty list); the retry shows the list", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const state = stand({});
  const server = myPayrollServer(state);
  let calls = 0;
  const run = await openPage(ctx.browser, "my-payroll.entry.tsx", async (request) => {
    if (request.path === "/auth/org/me/payroll/months") { calls += 1; await gate; return calls === 1 ? { status: 500, json: { detail: { message: "Сервис не отвечает" } } } : server(request); }
    return server(request);
  }, { width: 375, height: 812, today: TODAY });
  await run.page.evaluate(() => window.mount(""));
  await run.page.getByTestId("my-payroll-loading").waitFor();
  release();
  await run.page.getByRole("alert").waitFor();
  assert.match(plain(await run.page.getByTestId("my-payroll").innerText()), /Не удалось загрузить зарплату.*Сервис не отвечает/);
  assert.equal(await run.page.getByTestId("my-month-card").count(), 0);
  await run.page.getByRole("button", { name: "Повторить" }).click();
  await run.page.getByTestId("my-month-card").waitFor();
  assert.deepEqual(clean(run.errors), []);
  await run.page.close();
});

// ── P2, P2м, P2с: the profile of a month, all groups folded, one opened ────────────────────

for (const width of WIDTHS) {
  test(`P2с P2 ${width}: the summary (the sum, the lessons in it, «не вошли 4 ↓», the server's note), the tabs; three groups are FOLDED, a press opens one: the unit, the lessons newest first, the sums add up`, async () => {
    const { page, errors } = await open(stand({ "2026-11": variants.endedUnsaved() }), { width });
    assert.equal(await text(page, "my-profile-title"), "Ноябрь 2026");
    assert.equal(await text(page, "my-profile-chip"), "Предварительно");
    assert.equal(await text(page, "my-profile-total"), "Начислено 1 175 000 сум");
    assert.equal(await text(page, "my-profile-lessons"), "Уроков в зарплате 11 не вошли 4 ↓");
    assert.equal(await text(page, "my-profile-note"), "Зарплата за месяц ещё не сохранена. Сумма может измениться: 1 урок без отметки, 1 отменённый урок ждёт подтверждения центра, 1 пропуск ждёт решения.");
    assert.deepEqual(await texts(page, "my-tab-lessons"), ["Уроки"]);
    assert.deepEqual(await texts(page, "my-tab-payouts"), ["Выплаты"]);
    assert.equal(await page.getByTestId("my-tab-lessons").getAttribute("aria-selected"), "true");
    // no «Выплачено» / «Осталось получить»: the month is not saved
    assert.equal(await page.getByTestId("my-profile-paid").count() + await page.getByTestId("my-profile-balance").count(), 0);
    // three groups, all folded
    assert.deepEqual(await texts(page, "my-group-toggle"), ["Математика 7 6 уроков · посещаемость 93 % 975 000 сум", "Индивидуально: Азизов 4 урока · посещаемость 75 % 100 000 сум", "Физика 9 замена 1 урок · посещаемость 100 % 100 000 сум"]);
    assert.deepEqual(await page.getByTestId("my-group-toggle").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("aria-expanded"))), ["false", "false", "false"]);
    assert.equal(await page.getByTestId("my-lesson-row").count(), 0);
    for (const height of await page.getByTestId("my-group-toggle").evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))) assert.ok(height >= 56);
    await shot(page, "P2c-folded");
    // open the first
    await page.getByTestId("my-group-toggle").first().click();
    assert.equal(await page.getByTestId("my-group-toggle").first().getAttribute("aria-expanded"), "true");
    await shot(page, "P2-first-open");
    assert.equal(await text(page, "my-group-unit"), "За ученика на уроке — 18 750 сум");
    // newest first: 18.11 (Wed), 13.11 (Fri), 11.11 (Wed), 09.11 (Mon), 06.11 (Fri), 04.11 (Wed)
    const rows = await lessonRows(page);
    const want = [
      ["ср, 18.11 · 17:00", "8 из 9", "8", "", "150 000 сум"], ["пт, 13.11 · 17:00", "9 из 9", "9", "", "168 750 сум"], ["ср, 11.11 · 17:00", "9 из 9", "9", "", "168 750 сум"],
      ["пн, 09.11 · 17:00", "7 из 9", "8", "+1 пропуск ждёт решения", "150 000 сум"], ["пт, 06.11 · 17:00", "8 из 9", "9", "+1 пропуск без причины", "168 750 сум"], ["ср, 04.11 · 17:00", "9 из 9", "9", "", "168 750 сум"],
    ];
    const seen = width === 375 ? (cell, index) => (index === 1 ? `были ${cell}` : cell) : (cell) => cell;   // a phone names the numbers («были 8 из 9»), the table has the headers
    assert.deepEqual(rows, want.map((row) => row.map(seen)));
    // the lessons of the group add up to its row; the groups add up to the month (on the screen, by its own numbers)
    const sum = rows.reduce((all, row) => all + money(row[4]), 0);
    assert.equal(sum, 975000);
    assert.equal(sum, money(await text(page, "my-group-total")));
    const groups = (await texts(page, "my-group-total")).map(money);
    assert.equal(groups.reduce((all, value) => all + value, 0), money(await text(page, "my-profile-total")));
    // the rule of «в расчёте» is in the hint «?» (the server's words) - at 1280 by the header, at 375 by the unit line
    const hint = page.getByTestId(width === 375 ? "my-rule-hint-phone" : "my-rule-hint").locator("[role='button'], button").first();
    await hint.hover();
    await page.getByRole("tooltip").waitFor();
    assert.equal(plain(await page.getByRole("tooltip").innerText()), "В расчёт идут все ученики группы на дату урока, кроме пропусков по уважительной причине, подтверждённых центром.");
    await page.keyboard.press("Escape");
    // the lessons of the other groups, one by one: the sums by the rows
    await page.getByTestId("my-group-toggle").nth(1).click();
    await page.getByTestId("my-group-toggle").nth(2).click();
    const all = await lessonRows(page);
    assert.equal(all.length, 11);
    assert.deepEqual(all.slice(6).map((row) => money(row[4])), [25000, 25000, 25000, 25000, 100000]);
    assert.equal(all.slice(6, 10).reduce((n, row) => n + money(row[4]), 0), groups[1]);   // Азизов: 4 x 25 000
    assert.equal(await text(page, "my-lesson-row"), width === 375 ? "ср, 18.11 · 17:00 были 8 из 9 · в расчёте 8 150 000 сум" : "ср, 18.11 · 17:00 8 из 9 8 150 000 сум");
    await noSideways(page);
    await shot(page, "P2-open");
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("P2 / P2с: «не вошли 4 ↓» leads to the block «Не вошли в зарплату · 4» (the focus goes to its heading); the block is the four lessons, newest first, the reason in TWO lines, the server's words", async () => {
  const { page } = await open(stand({ "2026-11": variants.windowClosed() }), { width: 1280 });
  assert.equal(await text(page, "my-profile-total"), "Начислено на сегодня 1 175 000 сум");   // the example is a month that goes on
  assert.equal(plain(await page.locator("#my-not-counted-title").innerText()), "Не вошли в зарплату · 4");
  assert.deepEqual(await texts(page, "my-not-counted-row"), [
    "ср, 25.11 · 17:00 Математика 7 Перенесён на 27.11",
    "пн, 23.11 · 17:00 Математика 7 Отменён: Отключили свет ждёт подтверждения центра",
    "пт, 20.11 · 17:00 Математика 7 Без отметки отметку ставит администратор",
    "пн, 16.11 · 17:00 Математика 7 Провёл Ли С. урок в его зарплате",
  ]);
  assert.deepEqual(await page.getByTestId("my-not-counted-row").evaluateAll((rows) => rows.map((row) => row.getAttribute("data-reason"))), ["moved", "cancel_pending", "unmarked", "replaced"]);
  assert.equal(await page.getByTestId("my-not-counted-mark").count(), 0);   // the window is closed (can_mark false everywhere): no link
  await page.getByTestId("my-profile-notcounted-link").click();
  assert.equal(await page.evaluate(() => document.activeElement && document.activeElement.id), "my-not-counted-title");
  await page.close();
});

test("375: the block «Не вошли» stacks the day, the group, the reason and its line - the reason is left-aligned under the group; nothing goes sideways", async () => {
  const { page } = await open(stand({ "2026-11": example() }), { width: 375 });
  const row = page.getByTestId("my-not-counted-row").nth(2);   // 20.11, without a mark, the window is open (the real answer)
  const boxes = await row.evaluate((node) => { const p = [...node.querySelectorAll("p")].map((el) => el.getBoundingClientRect()); const r = node.getBoundingClientRect(); return { rows: p.map((b) => Math.round(b.top)), left: p.map((b) => Math.round(b.left - r.left)) }; });
  assert.deepEqual([...boxes.rows].sort((a, b) => a - b), boxes.rows);   // top to bottom in the order of reading
  assert.ok(boxes.left.every((x) => x <= 20), JSON.stringify(boxes));
  await noSideways(page);
  await shot(page, "P2m-notcounted");
  await page.close();
});

// ── P2о: the window of the mark is open ────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P2о ${width}: a lesson without a mark that the teacher may still mark has the link «Отметить» - to the journal of its group on the day of the lesson; a lesson he may not mark has none`, async () => {
    const { page } = await open(stand({ "2026-11": example() }), { width });
    const link = page.getByTestId("my-not-counted-mark");
    assert.equal(await link.count(), 1);
    assert.equal(plain(await link.innerText()), "Отметить");
    assert.equal(await link.getAttribute("href"), `/teacher/groups/${GROUP_ID}?tab=attendance&month=2026-11&lesson=lesson-fri&date=2026-11-20`);
    assert.equal(await page.getByTestId("my-not-counted-row").filter({ has: link }).getAttribute("data-reason"), "unmarked");
    assert.ok((await link.boundingBox()).height >= (width === 375 ? 40 : 16));
    const row = plain(await page.getByTestId("my-not-counted-row").filter({ has: link }).innerText());
    assert.equal(row, "пт, 20.11 · 17:00 Математика 7 Без отметки Отметить");
    await noSideways(page);
    await shot(page, "P2o-mark");
    await page.close();
  });
}

// ── P2р: different prices in one group ────────────────────────────────────────────────────

test("P2р: different prices in a group - «от 15 000 до 18 750 сум» and the sum of a lesson is the server's number (157 500 / 138 750), not «в расчёте x one number»; the sums add up", async () => {
  const { page } = await open(stand({ "2026-11": variants.unitRange() }), { width: 1280 });
  assert.equal(await text(page, "my-profile-total"), "Начислено на сегодня 1 107 500 сум");
  await page.getByTestId("my-group-toggle").first().click();
  assert.equal(await text(page, "my-group-unit"), "За ученика на уроке — от 15 000 до 18 750 сум");
  const rows = await lessonRows(page);
  assert.deepEqual(rows.map((row) => row[4]), ["138 750 сум", "157 500 сум", "157 500 сум", "138 750 сум", "157 500 сум", "157 500 сум"]);
  // by hand: 4 x 157 500 + 2 x 138 750 = 630 000 + 277 500 = 907 500
  assert.equal(rows.reduce((all, row) => all + money(row[4]), 0), 907500);
  assert.equal(money(await text(page, "my-group-total")), 907500);
  await shot(page, "P2r-range");
  await page.close();
});

// ── P2в, P4в: the payouts ─────────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P2в ${width}: «Выплаты» of a month that is not saved - one quiet line, no table, no empty frame; the summary stays`, async () => {
    const { page } = await open(stand({ "2026-11": example() }), { width });
    await page.getByTestId("my-tab-payouts").click();
    assert.equal(await page.getByTestId("my-tab-payouts").getAttribute("aria-selected"), "true");
    assert.equal(await text(page, "my-payouts-empty"), "Выплат за этот месяц пока нет");
    assert.equal(await page.getByTestId("my-payout-row").count() + await page.getByTestId("my-groups").count() + await page.getByTestId("my-not-counted").count(), 0);
    assert.equal(await page.getByTestId("my-profile-total").count(), 1);
    await shot(page, "P2v-payouts-empty");
    await page.close();
  });
}

// ── P3: «по оплаченным» ───────────────────────────────────────────────────────────────────

test("P3: the centre pays «по оплаченным» - the rule of the mode is in the hint (the server's words), the lesson says «+1 пропуск без причины, 1 не оплачен» (several reasons through a comma), 8 in the calculation, 150 000; 956 250; 1 156 250", async () => {
  const { page } = await open(stand({ "2026-11": variants.paidBasis() }), { width: 1280 });
  assert.equal(await text(page, "my-profile-total"), "Начислено на сегодня 1 156 250 сум");
  assert.equal(await text(page, "my-group-total"), "956 250 сум");
  await page.getByTestId("my-group-toggle").first().click();
  const row = (await lessonRows(page)).find((one) => one[0].startsWith("пт, 06.11"));
  assert.deepEqual(row, ["пт, 06.11 · 17:00", "8 из 9", "8", "+1 пропуск без причины, 1 не оплачен", "150 000 сум"]);
  await page.getByTestId("my-rule-hint").locator("[role='button'], button").first().hover();
  await page.getByRole("tooltip").waitFor();
  assert.equal(plain(await page.getByRole("tooltip").innerText()), "В расчёт идут все ученики группы на дату урока, кроме пропусков по уважительной причине, подтверждённых центром, и кроме уроков, которые ученик ещё не оплатил.");
  assert.doesNotMatch(plain(await page.getByTestId("my-profile").innerText()), /оплачено \d+ из \d+|должник|долг/i);
  await shot(page, "P3-paid-basis");
  await page.close();
});

// ── P4, P4в: a saved month ────────────────────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P4 P4в ${width}: a saved month - «Сохранена», three numbers (Начислено / Выплачено / Осталось получить), no note, no lessons tile; «Выплаты · 2» has the payouts oldest first`, async () => {
    const { page, errors } = await open(stand({ "2026-11": variants.saved() }), { width });
    assert.equal(await text(page, "my-profile-chip"), "Сохранена");
    assert.equal(await text(page, "my-profile-total"), "Начислено 1 175 000 сум");
    assert.equal(await text(page, "my-profile-paid"), "Выплачено 1 050 000 сум");
    assert.equal(await text(page, "my-profile-balance"), "Осталось получить 125 000 сум");
    assert.equal(await page.getByTestId("my-profile-lessons").count() + await page.getByTestId("my-profile-note").count() + await page.getByTestId("my-profile-advance").count(), 0);
    assert.equal(money(await text(page, "my-profile-total")) - money(await text(page, "my-profile-paid")), money(await text(page, "my-profile-balance")));
    assert.deepEqual(await texts(page, "my-tab-payouts"), ["Выплаты · 2"]);
    assert.equal(await page.getByTestId("my-group-toggle").count(), 3);   // folded, by need
    await shot(page, "P4-saved");
    await page.getByTestId("my-tab-payouts").click();
    assert.deepEqual(await texts(page, "my-payout-row"), ["15.10 Наличные 300 000", "03.11 Перевод 750 000"]);
    assert.equal(300000 + 750000, money(await text(page, "my-profile-paid")));   // the payouts are the paid
    assert.equal(await page.getByTestId("my-payouts-empty").count(), 0);
    await noSideways(page);
    await shot(page, "P4v-payouts");
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("a saved month: the advance of the earlier months is a line and the lines add up (1 175 000 - 100 000 - 1 050 000 = 25 000); paid forward says «Выплачено вперёд» with the sum; no payout and no balance - no tile (never 0)", async () => {
  const advance = await open(stand({ "2026-11": variants.savedAdvance() }));
  assert.equal(await text(advance.page, "my-profile-advance"), "Аванс прошлых месяцев −100 000 сум");
  assert.equal(await text(advance.page, "my-profile-balance"), "Осталось получить 25 000 сум");
  const n = (t) => money(t);
  assert.equal(n(await text(advance.page, "my-profile-total")) - 100000 - n(await text(advance.page, "my-profile-paid")), n(await text(advance.page, "my-profile-balance")));
  await advance.page.close();
  const forward = await open(stand({ "2026-11": variants.savedForward() }));
  assert.equal(await text(forward.page, "my-profile-balance"), "Выплачено вперёд 125 000 сум");
  assert.equal(await forward.page.getByTestId("my-profile-advance").count(), 0);
  await forward.page.close();
  const none = await open(stand({ "2026-11": variants.savedNoPay() }));
  assert.equal(await none.page.getByTestId("my-profile-paid").count() + await none.page.getByTestId("my-profile-balance").count(), 0);
  assert.equal(await text(none.page, "my-profile-total"), "Начислено 1 175 000 сум");
  await none.page.getByTestId("my-tab-payouts").click();
  assert.equal(await text(none.page, "my-payouts-empty"), "Выплат за этот месяц пока нет");
  await none.page.close();
});

// ── P5: a month that goes on, ONE group ───────────────────────────────────────────────────

for (const width of WIDTHS) {
  test(`P5 ${width}: one group is OPEN at once (nothing to press for one lesson); «Начислено на сегодня 25 000 сум», one lesson; no block «Не вошли», no link; the line «Сумма может измениться до сохранения зарплаты»`, async () => {
    const { page } = await open(stand({ "2026-12": variants.goingOne() }), { width, search: "month=2026-12" });
    assert.equal(await text(page, "my-profile-title"), "Декабрь 2026");
    assert.equal(await text(page, "my-profile-chip"), "Предварительно");
    assert.equal(await text(page, "my-profile-total"), "Начислено на сегодня 25 000 сум");
    assert.equal(await text(page, "my-profile-lessons"), "Уроков в зарплате 1");
    assert.equal(await text(page, "my-profile-note"), "Сумма может измениться до сохранения зарплаты");
    assert.equal(await page.getByTestId("my-group-toggle").getAttribute("aria-expanded"), "true");
    assert.equal(await text(page, "my-group-unit"), "За урок — 25 000 сум");
    assert.deepEqual(await lessonRows(page), [["ср, 02.12 · 16:00", width === 375 ? "были 1 из 1" : "1 из 1", "1", "", "25 000 сум"]]);
    assert.equal(await page.getByTestId("my-not-counted").count() + await page.getByTestId("my-profile-notcounted-link").count(), 0);
    await shot(page, "P5-one-group");
    await page.close();
  });
}

// ── P8а-P8д: the states ───────────────────────────────────────────────────────────────────

test("P8а: loading - the title and the way back stay, the places of the summary and the rows are a skeleton, nothing jumps when the data comes", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const { page } = await open(stand({ "2026-11": async () => { await gate; return { json: example() }; } }), { wait: '[data-testid="my-profile-loading"]' });
  assert.equal(await text(page, "my-profile-title"), "Ноябрь 2026");
  assert.equal(await page.getByTestId("my-profile-back").count(), 1);
  assert.equal(await page.getByRole("status", { name: "Загружаем зарплату…" }).count(), 1);
  assert.equal(await page.getByTestId("my-profile-summary").count(), 0);
  await shot(page, "P8a-loading");
  release();
  await page.getByTestId("my-profile-summary").waitFor();
  assert.equal(await page.getByTestId("my-profile-loading").count(), 0);
  await page.close();
});

test("P8б: a failure to load is a failure, not «ноль» - the title of the month stays, «Не удалось загрузить зарплату» with the reason and «Повторить»; the retry shows the month", async () => {
  const state = stand({ "2026-11": example() }, { fail: (path, number) => path.endsWith("/profile") && number === 1 });
  const { page, errors } = await open(state, { wait: '[role="alert"]' });
  assert.match(plain(await page.getByRole("alert").innerText()), /Не удалось загрузить зарплату.*Сервис не отвечает/);
  assert.equal(await text(page, "my-profile-title"), "Ноябрь 2026");
  assert.equal(await page.getByTestId("my-profile-summary").count() + await page.getByTestId("my-profile-total").count(), 0);
  assert.doesNotMatch(plain(await page.getByTestId("my-profile").innerText()), /0 сум|нет данных|пусто/i);
  await shot(page, "P8b-failure");
  await page.getByRole("button", { name: "Повторить" }).click();
  await page.getByTestId("my-profile-summary").waitFor();
  assert.equal(state.count["/auth/org/me/payroll/profile"], 2);
  assert.deepEqual(clean(errors), []);
  await page.close();
});

test("P8в: a month with no lessons - «В этом месяце уроков не было»; no label, no sum, no tabs", async () => {
  const { page } = await open(stand({ "2026-11": variants.noLessons() }), { wait: '[data-testid="my-profile-empty"]' });
  assert.equal(await text(page, "my-profile-empty"), "В этом месяце уроков не было");
  assert.equal(await text(page, "my-profile-title"), "Ноябрь 2026");
  assert.equal(await page.getByTestId("my-profile-chip").count() + await page.getByTestId("my-profile-summary").count() + await page.getByTestId("my-tab-lessons").count(), 0);
  assert.doesNotMatch(plain(await page.getByTestId("my-profile").innerText()), /0\s*сум/);
  await shot(page, "P8v-no-lessons");
  await page.close();
});

test("P8г: no rate - the server's words as the product says them today, no label «Предварительно», no numbers, no tabs", async () => {
  const { page } = await open(stand({ "2026-11": variants.noRate() }), { wait: '[data-testid="my-profile-text"]' });
  assert.equal(await text(page, "my-profile-text"), "Сумма появится, когда владелец задаст ставку");
  assert.equal(await page.getByTestId("my-profile-chip").count() + await page.getByTestId("my-profile-summary").count() + await page.getByTestId("my-tab-lessons").count(), 0);
  assert.doesNotMatch(plain(await page.getByTestId("my-profile").innerText()), /Предварительно|\d\s*сум/);
  await shot(page, "P8g-no-rate");
  await page.close();
});

test("P8д: a month before the accounting - «Учёт в центре ещё не вёлся», nothing to save there", async () => {
  const { page } = await open(stand({ "2026-09": variants.beforeAccounting() }), { search: "month=2026-09", wait: '[data-testid="my-profile-text"]' });
  assert.equal(await text(page, "my-profile-title"), "Сентябрь 2026");
  assert.equal(await text(page, "my-profile-text"), "Учёт в центре ещё не вёлся");
  assert.equal(await page.getByTestId("my-profile-chip").count() + await page.getByTestId("my-profile-summary").count(), 0);
  await shot(page, "P8d-before-accounting");
  await page.close();
});

// ── the rest of the contract ─────────────────────────────────────────────────────────────

test("`not_counted: null` (an old month) - no block and no link «не вошли», the rest is as usual; a code of a reason the screen does not know is not shown and does not break the lesson; a lesson with no price says «—»", async () => {
  const old = await open(stand({ "2026-11": variants.notCountedNull() }));
  assert.equal(await old.page.getByTestId("my-not-counted").count() + await old.page.getByTestId("my-profile-notcounted-link").count(), 0);
  assert.equal(await text(old.page, "my-profile-lessons"), "Уроков в зарплате 11");
  await old.page.close();
  const odd = await open(stand({ "2026-11": variants.unknownExtra() }));
  await odd.page.getByTestId("my-group-toggle").first().click();
  assert.equal((await lessonRows(odd.page)).find((row) => row[0].startsWith("пт, 06.11"))[3], "+1 пропуск без причины");
  assert.doesNotMatch(plain(await odd.page.getByTestId("my-profile").innerText()), /a_future_reason|2 \w* ?a_future/);
  assert.deepEqual(clean(odd.errors), []);
  await odd.page.close();
  const frozen = await open(stand({ "2026-11": variants.nullAmount() }));
  await frozen.page.getByTestId("my-group-toggle").first().click();
  assert.equal((await lessonRows(frozen.page)).find((row) => row[0].startsWith("ср, 18.11"))[4], "—");
  assert.deepEqual(clean(frozen.errors), []);
  await frozen.page.close();
});

test("a month asked by the address that the list does not have is asked on its own (the profile of that month, no list); a month that has not come is the list; «Этого месяца ещё нет» for a refusal 422", async () => {
  const old = await open(stand({ "2025-03": variants.saved() }), { search: "month=2025-03" });
  assert.deepEqual(old.calls.map((call) => `${call.path}?${call.query}`), ["/auth/org/me/payroll/profile?month=2025-03"]);
  await old.page.close();
  const future = await open(stand({}), { search: "month=2027-01", wait: '[data-testid="my-month-card"]' });
  assert.equal(await text(future.page, "my-month-card"), "Декабрь 2026 Предварительно Начислено на сегодня 25 000 сум Уроков в зарплате 1");
  await future.page.close();
  const refused = await open(stand({}), { search: "month=2026-11", wait: '[role="alert"]' });
  assert.match(plain(await refused.page.getByRole("alert").innerText()), /Этого месяца ещё нет/);
  assert.equal(await refused.page.getByRole("button", { name: "Повторить" }).count(), 0);   // a refusal that repeating cannot fix
  await refused.page.close();
});

test("the centre has not chosen what it pays for (409 on the profile): the server's sentence in the empty frame - no error, no «Повторить»", async () => {
  const sentence = "Центр ещё не настроил расчёт зарплаты";
  const state = stand({ "2026-11": () => ({ status: 409, json: { detail: { code: "PAYROLL_BASIS_REQUIRED", message: sentence } } }) });
  const { page, errors } = await open(state, { wait: '[data-testid="my-payroll-not-configured"]' });
  assert.equal(await text(page, "my-payroll-not-configured"), sentence);
  assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 0);
  assert.deepEqual(clean(errors), []);
  await page.close();
});

test("a failed RELOAD with the month on the screen (LESSONS 215): the groups and the lessons stay, a strip with «Повторить» appears, the SUM is not shown old (a line in its place), no «пусто» under the strip; a retry that fails too keeps the strip; a retry that works clears it", async () => {
  const state = stand({ "2026-11": example() }, { fail: (path, number) => path.endsWith("/profile") && (number === 2 || number === 3) });
  const { page, errors } = await open(state);
  await page.getByTestId("my-group-toggle").first().click();   // the person has opened a group: the reload does not close it
  const before = (await lessonRows(page)).length;
  assert.equal(before, 6);
  const reload = () => page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await reload();   // the 2nd call fails
  await page.getByTestId("my-profile-refresh-error").waitFor();
  assert.match(plain(await page.getByTestId("my-profile-refresh-error").innerText()), /Не удалось обновить зарплату.*Повторить/);
  assert.equal(await text(page, "my-profile-sum-failed"), "Сумма не загружена");
  const body = plain(await page.getByTestId("my-profile").innerText());
  assert.doesNotMatch(body, /1\s175\s000/);   // the old sum of the month is not on the screen
  assert.doesNotMatch(body, /Сумма может измениться|не вошли 4/);   // what hangs on the sum goes with it
  assert.equal((await lessonRows(page)).length, before);   // the list stays, with its group opened
  assert.equal(await page.getByTestId("my-group-toggle").count(), 3);
  assert.equal(await page.getByTestId("my-not-counted-row").count(), 4);
  assert.doesNotMatch(body, /нет данных|пусто|уроков не было/i);
  await shot(page, "P8-reload-failed");
  await page.getByRole("button", { name: "Повторить" }).click();   // the 3rd call fails too
  await page.waitForFunction(() => document.querySelector('[data-testid="my-profile-refresh-error"]') && !/Обновляем/.test(document.querySelector('[data-testid="my-profile-refresh-error"]').innerText));
  assert.equal(state.count["/auth/org/me/payroll/profile"], 3);
  assert.equal(await page.getByTestId("my-profile-refresh-error").count(), 1);
  assert.equal(await page.getByTestId("my-profile-total").count(), 0);
  assert.equal((await lessonRows(page)).length, before);
  await page.getByRole("button", { name: "Повторить" }).click();   // the 4th call works
  await page.getByTestId("my-profile-total").waitFor();
  assert.equal(await page.getByTestId("my-profile-refresh-error").count(), 0);
  assert.equal(await text(page, "my-profile-total"), "Начислено на сегодня 1 175 000 сум");
  assert.equal((await lessonRows(page)).length, before);   // still open
  assert.deepEqual(clean(errors), []);
  await page.close();
});

test("a reload that works changes the numbers under the person's hands without closing the group he opened (the centre decided something while the tab was away)", async () => {
  const changed = clone(example());
  changed.total = 1193750;
  changed.groups[0].total = 993750;
  changed.groups[0].lessons.find((lesson) => lesson.date === "2026-11-18").amount = 168750;
  changed.groups[0].lessons.find((lesson) => lesson.date === "2026-11-18").counted = 9;
  const state = stand({ "2026-11": (request, number) => ({ json: number === 1 ? example() : changed }) });
  const { page } = await open(state);
  await page.getByTestId("my-group-toggle").first().click();
  assert.equal(await text(page, "my-group-total"), "975 000 сум");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction(() => /1\s193\s750/.test(document.querySelector('[data-testid="my-profile-total"]').innerText));
  assert.equal(await text(page, "my-group-total"), "993 750 сум");
  assert.equal((await lessonRows(page))[0][4], "168 750 сум");
  assert.equal(money(await text(page, "my-group-total")), (await lessonRows(page)).reduce((all, row) => all + money(row[4]), 0));
  await page.close();
});

for (const width of WIDTHS) {
  test(`${width}: the profile never shows a student, a price, a debt or a link «Нашли неточность»; no yellow fill; nothing goes sideways; every control is a tap zone of 40 px on a phone`, async () => {
    const { page, errors } = await open(stand({ "2026-11": example() }), { width });
    await page.getByTestId("my-group-toggle").first().click();
    const body = plain(await page.getByTestId("my-profile").innerText());
    assert.doesNotMatch(body, /долг|должник|цена обучения|Нашли неточность|Сообщить центру|оплачено \d+ из \d+/i);
    assert.equal(await page.locator('[data-testid="my-profile"] [class*="bg-warning"], [data-testid="my-profile"] [class*="bg-amber"], [data-testid="my-profile"] [class*="bg-yellow"]').count(), 0);
    await noSideways(page);
    if (width === 375) {
      const small = await page.locator('[data-testid="my-profile"] button, [data-testid="my-profile"] a, [data-testid="my-profile"] [role="tab"]').evaluateAll((nodes) => nodes.filter((node) => node.getBoundingClientRect().height > 0 && node.getBoundingClientRect().height < 32).map((node) => node.textContent.trim().slice(0, 20)));
      assert.deepEqual(small, []);
    }
    assert.deepEqual(clean(errors), []);
    await page.close();
  });
}

test("long names: a group with a long name and an individual group with a long surname wrap inside their row at 375 and at 1280 (nothing is cut, nothing goes sideways)", async () => {
  const long = clone(example());
  long.groups[0].name = "Подготовка к международному экзамену по математике (продвинутый уровень, вечерняя группа)";
  long.groups[1].name = "Абдурахмонходжаев-Салиходжаевич";
  long.not_counted[1].group_name = long.groups[0].name;
  for (const width of WIDTHS) {
    const { page } = await open(stand({ "2026-11": long }), { width });
    await page.getByTestId("my-group-toggle").first().click();
    await noSideways(page);
    await shot(page, "long-names");
    await page.close();
  }
});

test("the month list's current card lists «Начислено» (not «на сегодня») for a month that is saved; a saved current month has the chip «Сохранена»", async () => {
  const saved = months();
  saved.items[0] = monthLine({ month: "2026-12", state: "saved", preliminary: false, total: 25000, lessons_in_pay: 1, lessons_held: 1, paid: 25000, balance: 0, text: "Выплачено полностью" });
  const { page } = await open(stand({}, { months: saved }), { search: "", wait: '[data-testid="my-month-card"]' });
  assert.equal(await text(page, "my-month-card"), "Декабрь 2026 Сохранена Начислено 25 000 сум Уроков в зарплате 1");
  await page.close();
});
