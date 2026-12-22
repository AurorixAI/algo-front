// «Деньги-1 / Б» in a real browser (headless Chromium, the CSS of the project): the window of a price and of the mode show every student «было → станет», «Оплата с» exists only with the money right,
// «К оплате» is apart from «Должники» (PAY-DUE: no red notice), the group form has a price only for the money right.  Layout probe on 1280 / 1024 / 375; PNGs in artifacts/analysis/money1_b_screens/.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const X = require("./helpers/money-b-fixture.cjs");
const RF = require("./helpers/regime-preview-fixture.cjs");

const root = path.join(__dirname, "..");
const SHOTS = path.join(root, "..", "artifacts", "analysis", "money1_b_screens");
const WIDTHS = [[1280, 900], [1024, 800], [375, 812]];
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  fs.mkdirSync(SHOTS, { recursive: true });
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const plain = (text) => (text ?? "").replace(/[\s ]+/g, " ").trim();
const OWNER = { role: "owner", org_role: "owner" };
const ADMIN_NO_MONEY = { role: "admin", org_role: "admin", payments_access: false };
const ADMIN_MONEY = { role: "admin", org_role: "admin", payments_access: true };
const isDry = (r) => /dry_run=(true|1)/.test(r.query);
/** Waits (up to 5 s) until `check()` holds - a probe is sent after a pause, so a test asks for the probe it needs instead of reading the list at once. */
const until = async (check, what) => { const end = Date.now() + 5000; while (Date.now() < end) { if (check()) return; await new Promise((r) => setTimeout(r, 50)); } assert.fail(`waited 5 s: ${what}`); };

async function probe(page, selector, label) {
  const result = await page.evaluate(layoutProbe, selector);
  assert.deepEqual(result.bad, [], `${label}: ${result.bad.join(" | ")}`);
  assert.ok(result.scroll <= 0, `${label}: the page scrolls sideways by ${result.scroll}`);
}
async function atAllWidths(entry, answer, run, shotName) {
  for (const [width, height] of WIDTHS) {
    const ctx = await openPage(browser, entry, answer, { width, height });
    await run(ctx, width);
    if (shotName) await ctx.page.screenshot({ path: path.join(SHOTS, `${shotName}-${width}.png`) });
    await ctx.page.close();
  }
}

const priceServer = (request) => {
  if (request.method === "PUT" && request.path === "/auth/org/groups/g1/price" && isDry(request)) return { json: { dry_run: true, impact: X.PRICE_IMPACT, current: null, history: null } };
  return null;
};

test("Б3: the price window - EVERY affected student «было → станет» in lessons, dates and the next period; individual prices apart; no overflow on 1280 / 1024 / 375", async () => {
  await atAllWidths("money-b.entry.tsx", priceServer, async ({ page, errors }, width) => {
    await page.evaluate(() => window.mount("priceDialog", { role: "owner", org_role: "owner" }, {}));
    await page.fill("#group-price-amount", "700 000");
    await page.waitForSelector('[data-testid="price-impact-money-students"]');
    const names = await page.locator('[data-testid="whatif-student"] > p span:first-child').allTextContents();
    assert.deepEqual(names.map(plain), ["Каримова Алия", "Назаров Тимур", "Юлдашев Рустам"]);
    const text = plain(await page.textContent('[data-testid="price-impact-money-students"]'));
    assert.match(text, /Оплачено уроков.*12.*10.*−2 урока/);
    assert.match(text, /Оплачено до.*04\.12\.2026.*29\.11\.2026.*−5 дней/);
    assert.match(text, /Следующий период с 05\.12\.2026.*300 000 сум.*400 000 сум.*\+100 000 сум/);
    assert.equal(plain(await page.textContent('[data-testid="price-impact-money-summary"]')), "Изменится у 3 учеников");
    const whole = plain(await page.textContent('[role="dialog"]'));
    assert.equal((whole.match(/индивидуальн/gi) ?? []).length, 1, "the individual price is said ONCE (its title), not three times");
    assert.ok(!/аванс уменьшится на 50 000/.test(whole), "the sentence of the server is not repeated over its own table");
    // no inner scroll: the list is as tall as its rows, only the body of the window scrolls
    assert.equal(await page.evaluate(() => { const ul = document.querySelector('[data-testid="price-impact-money-students"] ul'); return ul.scrollHeight - ul.clientHeight; }), 0);
    assert.match(plain(await page.textContent('[data-testid="price-impact-money-overrides"]')), /Индивидуальная цена — не меняется.*Юсупов Бек · 250 000 сум · цена группы 600 000 сум → 700 000 сум/);
    assert.match(plain(await page.textContent('[data-testid="price-impact-money-totals"]')), /Оплаченных уроков станет меньше\s*на 2.*Следующий период дороже в сумме, 1 ученик\s*\+100 000 сум/);
    assert.equal(plain(await page.textContent('[data-testid="price-impact-money-asof"]')), "Числа — на 01.12.2026, когда цена дойдёт до учеников");
    // the numbers go to the right edge on a wide screen (DESIGN decision 1)
    if (width >= 640) {
      const alignOf = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).textAlign, sel);
      assert.equal(await alignOf('[data-testid="whatif-row"] [data-col="after"]'), "right");
      assert.equal(await alignOf('[data-testid="whatif-row"] [data-col="delta"]'), "right");
    }
    assert.equal(await page.locator('[data-testid="group-price-save"]').isDisabled(), false);
    await probe(page, '[role="dialog"]', `price ${width}`);
    assert.deepEqual(errors.filter((e) => !/404|Failed to load/.test(e)), []);
  }, "01-price-window");
});

test("Б3: the window of the mode - the confirm waits for the answer and names the action; the answer is the OUTCOME (REGIME-PREVIEW: sections, rows, names folded), no 30-day charge, no «Что изменится» frame; no overflow on 1280 / 1024 / 375", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const server = async (request) => {
    if (request.method === "PUT" && request.path === "/auth/org/settings/payments" && isDry(request)) { await gate; return { json: { dry_run: true, regime_impact: RF.MAIN, period_mode: "calendar" } }; }
    return null;
  };
  const { page } = await openPage(browser, "money-b.entry.tsx", server, { width: 1280, height: 900 });
  await page.evaluate(() => window.mount("regime", { role: "owner", org_role: "owner" }, { changes: { billing_day: 10 } }));
  await page.waitForSelector('[data-testid="regime-skeleton"]');
  assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), true, "the button waits for the answer");
  assert.equal(plain(await page.textContent('[role="dialog"] h2')), "Способ оплаты", "REGIME-PREVIEW п.6: the heading is neutral while the calculation runs (it does not jump)");
  release();
  await page.waitForSelector('[data-testid="regime-outcome"]');
  assert.equal(plain(await page.textContent('[role="dialog"] h2')), "Изменить день общего месяца?", "the question of the kind of change is put together with the content");
  assert.equal(await page.locator('[data-testid="regime-confirm"]').isDisabled(), false);
  assert.equal(plain(await page.textContent('[data-testid="regime-confirm"]')), "Изменить день");
  const whole = plain(await page.textContent('[role="dialog"]'));
  assert.match(whole, /Смена коснётся 15 учеников/);
  assert.match(whole, /Переход 11\.12 · 9 учеников/);
  assert.ok(!/за 30 дней|Что изменится|Начислено/.test(whole), "the old frame and the 30-day charge are gone");
  assert.equal(await page.locator('[data-testid="regime-special-row"][data-reason="override_price"]').count(), 1, "the student with an individual price stands apart, with his reason");
  await page.close();
  await atAllWidths("money-b.entry.tsx", (r) => (r.method === "PUT" && isDry(r) ? { json: { dry_run: true, regime_impact: RF.MAIN } } : null), async ({ page: p }, width) => {
    await p.evaluate(() => window.mount("regime", { role: "owner", org_role: "owner" }, { changes: { billing_day: 10 } }));
    await p.waitForSelector('[data-testid="regime-outcome"]');
    await p.waitForTimeout(600);      // the window fades in
    await probe(p, '[role="dialog"]', `regime ${width}`);
  }, "02-regime-window");
});

const STUDENT2 = { id: "st8", first_name: "Второй", last_name: "Ученик", full_name: "Ученик Второй", class_level: 7, status: "new", group_id: null, current_group_id: null, groups_count: 0 };
const STUDENT = { id: "st9", first_name: "Новый", last_name: "Ученик", full_name: "Ученик Новый", class_level: 7, status: "new", group_id: null, current_group_id: null, groups_count: 0 };
const drawerServer = (extra) => (request) => {
  const own = extra ? extra(request) : null;
  if (own) return own;
  if (request.method === "GET" && request.path === "/auth/org/groups") return { json: [{ id: "g2", name: "7-Б Геометрия" }] };
  if (request.method === "GET" && request.path === "/auth/org/students") return { json: { items: [STUDENT, STUDENT2], total: 2 } };
  if (request.method === "GET" && request.path === "/auth/org/groups/g2/pay-from-default") return { json: { today: "2026-11-06", first_lesson: "2026-11-09", default_pay_from: "2026-11-09", text: "Оплата с 09.11.2026 — ближайшее занятие группы", day_reason: "ближайшее занятие группы" } };
  if (request.method === "POST" && request.path === "/auth/org/groups/g2/students/st9" && !isDry(request)) return { json: { status: "added", billing: { pay_from: "2026-11-12", explicit: true, default_pay_from: "2026-11-09", first_lesson: "2026-11-09", text: "Оплата считается с 12.11.2026: так выбрал сотрудник", day_reason: "так выбрал сотрудник" } } };
  if (request.method === "POST" && request.path === "/auth/org/groups/g2/students/bulk") return { json: { group_id: "g2", added: 1, skipped: 0, skipped_details: [], warnings: [] } };
  return null;
};
async function openDrawer(user, server) {
  const ctx = await openPage(browser, "money-b.entry.tsx", drawerServer(server), { width: 1280, height: 900 });
  await ctx.page.evaluate(([u]) => window.mount("addDrawer", u, { summary: u.payments_access === false ? undefined : { accountingStart: "2026-09-01" }, refresh: false }), [user]);
  if (user.payments_access !== false) await ctx.page.evaluate(() => 0);
  await ctx.page.fill('input[placeholder^="Поиск по имени"]', "Ув");
  await ctx.page.click('label:has-text("Ученик Новый")');
  return ctx;
}
/** the day, the price and the opening balance live under «Изменить» of the conditions line */
const openTerms = async (page) => { await page.waitForSelector('[data-testid="enrol-terms-toggle"]'); if (!(await page.locator('[data-testid="enrol-terms-edit"]').count())) await page.click('[data-testid="enrol-terms-toggle"]'); await page.waitForSelector('[data-testid="pay-from"]'); };
const bulk = (calls) => calls.filter((c) => c.method === "POST" && c.path === "/auth/org/groups/g2/students/bulk" && !isDry(c));
const single = (calls) => calls.filter((c) => c.method === "POST" && c.path === "/auth/org/groups/g2/students/st9" && !isDry(c));

test("Б1: the owner sees «Оплата с» with the first lesson by default; the shown day is ALWAYS sent (also the default); a changed day is sent", async () => {
  for (const user of [OWNER, ADMIN_MONEY]) {
    const { page, calls } = await openDrawer(user);
    await openTerms(page);
    assert.equal(await page.inputValue("#add-student-pay-from"), "09.11.2026");
    assert.equal(await page.locator('[data-testid="pay-from-hint"]').count(), 0, "no line under the field (Money-2 fix 10B)");
    assert.match(plain(await page.textContent('[data-testid="pay-from"]')), /По умолчанию 09\.11$/, "the default day is said under the field, there is no «?» in the window");
    assert.equal(await page.getByLabel("Пояснение").count(), 0, "no «?»");
    await page.click('[data-testid="enrol-submit"]');
    await page.waitForTimeout(250);
    assert.equal(bulk(calls).length, 1);
    assert.equal(bulk(calls)[0].body.pay_from, "2026-11-09", "the shown day is sent also when it is the default (the server counts its default anew at saving: window = record)");
    await page.close();
  }
  const { page, calls } = await openDrawer(OWNER);
  await openTerms(page);
  await page.fill("#add-student-pay-from", "12.11.2026");
  await page.keyboard.press("Tab");
  await page.waitForSelector('[data-testid="pay-from-reset"]');
  await page.click('[data-testid="enrol-submit"]');
  await page.waitForTimeout(250);
  assert.equal(bulk(calls).length, 0);
  assert.equal(single(calls)[0].body.pay_from, "2026-11-12", "a chosen day goes through the route that answers the server's sentence");
  await page.waitForTimeout(100);
  assert.match(await page.evaluate(() => window.__log.join("|")), /Оплата считается с 12\.11\.2026: так выбрал сотрудник/);
  await page.close();
});

test("Б1: a day in the past - the card says the term of the server «К оплате до …» and the sum before the button", async () => {
  const server = (request) => {
    if (request.method === "POST" && request.path === "/auth/org/groups/g2/students/bulk" && isDry(request)) return { json: { group_id: "g2", dry_run: true, added: 1, skipped: 0, students: [{ student_id: "st9", billing: { pay_from: "2026-10-26", explicit: true, default_pay_from: "2026-11-09", first_lesson: "2026-11-09", text: "x", immediate: { amount: 300000, lessons: 14, text: "К оплате до 24.11: 300 000 сум (за 14 уроков)" } } }], immediate_total: { amount: 300000, lessons: 14, students: 1, text: "Всего сразу начислится 300 000 сум (за 14 уроков)" } } };
    return null;
  };
  const { page, calls } = await openDrawer(OWNER, server);
  await openTerms(page);
  await page.fill("#add-student-pay-from", "26.10.2026");
  await page.keyboard.press("Tab");
  await page.waitForSelector('[data-testid="summary-bar-sum"]');
  assert.equal(plain(await page.textContent('[data-testid="summary-bar-sum"]')), "300 000 сум", "ONE student: the total in the bar (R3 №12), no list with his name");
  assert.equal(await page.locator('[data-testid="enrol-by-student-toggle"], [data-testid="enrol-by-student"]').count(), 0);
  const dry = calls.filter((c) => isDry(c) && /students\/bulk$/.test(c.path));
  assert.equal(dry.length >= 1, true);
  // the probe that carries the chosen day is asked for by its field (a later probe of the form, once it has settled, may carry none)
  await until(() => calls.some((c) => isDry(c) && /students\/bulk$/.test(c.path) && c.body && c.body.pay_from === "2026-10-26"), "a dry run with pay_from 2026-10-26");
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, "09-pay-from-past-immediate-1280.png") });
  await page.close();
});

test("Б1: an administrator WITHOUT the money right - no date field and no line about the day (fix10В), no pay_from and no sum in the request or on the screen", async () => {
  const { page, calls } = await openDrawer(ADMIN_NO_MONEY);
  await page.waitForSelector('[data-testid="enrol-submit"]');
  await page.waitForTimeout(300);
  assert.equal(await page.locator("#add-student-pay-from").count(), 0, "not blocked - absent");
  assert.equal(await page.locator('[data-testid="pay-from-line"]').count(), 0, "the day sentence gives a role without money nothing to decide");
  assert.ok(!/сум/.test(await page.textContent('[role="dialog"]')), "no sum");
  assert.equal(await page.locator('[data-testid="enrol-terms"]').count(), 0, "no conditions line: nothing of money to decide");
  await page.click('[data-testid="enrol-submit"]');
  await page.waitForTimeout(250);
  assert.equal(bulk(calls)[0].body.pay_from, undefined);
  assert.ok(!calls.some((c) => isDry(c) && c.body && c.body.pay_from), "no dry run of the charge without the money right: the probe of `leave_undo` (a plain add of one student, once the form has settled) carries no day and no sum")
  await page.close();
});

test("Б1: PAY_FROM_RANGE is told in words under the form", async () => {
  const server = (request) => (request.method === "POST" && request.path === "/auth/org/groups/g2/students/st9" && !isDry(request)
    ? { status: 422, json: { detail: { code: "PAY_FROM_RANGE", message: "«Оплата с» — не раньше начала учёта центра (01.09.2026) и не позже чем через 62 дня от сегодня" } } } : null);
  const { page } = await openDrawer(OWNER, server);
  await openTerms(page);
  await page.fill("#add-student-pay-from", "12.11.2026");
  await page.keyboard.press("Tab");
  await page.click('[data-testid="enrol-submit"]');
  await page.waitForSelector('[role="alert"]');
  assert.match(plain(await page.textContent('[role="alert"]')), /«Оплата с» — не раньше начала учёта центра \(01\.09\.2026\) и не позже чем через 62 дня от сегодня/);
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, "13-pay-from-range-error-1280.png") });
  await page.close();
});

test("Б1 screens: the field of the owner on 1280 / 1024 / 375", async () => {
  for (const [width, height] of WIDTHS) {
    const ctx = await openPage(browser, "money-b.entry.tsx", drawerServer(), { width, height });
    await ctx.page.evaluate(([u]) => window.mount("addDrawer", u, { summary: { accountingStart: "2026-09-01" } }), [OWNER]);
    await ctx.page.fill('input[placeholder^="Поиск по имени"]', "Ув");
    await ctx.page.click('label:has-text("Ученик Новый")');
    await openTerms(ctx.page);
    await ctx.page.waitForTimeout(700);      // the drawer slides in
    await probe(ctx.page, '[role="dialog"]', `add ${width}`);
    await ctx.page.screenshot({ path: path.join(SHOTS, `03-add-student-pay-from-${width}.png`) });
    await ctx.page.close();
  }
});

test("Б2: the price field of a new group - owner and administrator with money only; a teacher / no money - the field is not there, no price is sent", async () => {
  const create = (calls) => calls.filter((c) => c.method === "POST" && c.path === "/auth/org/groups");
  const server = (request) => (request.method === "POST" && request.path === "/auth/org/groups" ? { json: { id: "g9", name: "5А", class_level: 9 } } : null);
  for (const [user, props, has] of [[OWNER, {}, true], [ADMIN_MONEY, {}, true], [ADMIN_NO_MONEY, {}, false], [{ role: "teacher", org_role: "teacher" }, { self: true }, false]]) {
    const { page, calls } = await openPage(browser, "money-b.entry.tsx", server, { width: 1280, height: 900 });
    await page.evaluate(([u, p]) => window.mount("groupCreate", u, p), [user, props]);
    await page.fill("#group-create-nazvanie-gruppy", "5А");
    assert.equal(await page.locator("#group-create-price").count(), has ? 1 : 0, JSON.stringify(user));
    if (has) {
      assert.match(plain(await page.textContent('label[for="group-create-price"]')), /^Цена в месяц \(необязательно\)$/);
      await page.fill("#group-create-price", "450000");
      if (user === OWNER) { await page.waitForTimeout(600); await page.screenshot({ path: path.join(SHOTS, "11-group-create-price-1280.png") }); }
    }
    await page.click('button:has-text("Создать группу")');
    await page.waitForTimeout(250);
    assert.equal(create(calls).length, 1);
    assert.equal(create(calls)[0].body.price, has ? 450000 : undefined);
    await page.close();
  }
});

const paymentsServer = (extra) => (request) => {
  if (extra) { const own = extra(request); if (own) return own; }
  if (request.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
  if (request.path === "/auth/org/payments/status") {
    const tab = /bucket=([a-z_]+)/.exec(request.query)[1];
    const items = tab === "to_pay" ? [X.WAITING] : tab === "debtors" ? [X.DEBTOR] : [];
    const amount = tab === "to_pay" ? 300000 : tab === "debtors" ? 600000 : 0;
    return { json: { items, total: items.length, students: items.length, amount_total: amount, limit: 50, offset: 0 } };
  }
  if (request.path === "/auth/org/groups") return { json: [{ id: "g1", name: "7-А Алгебра", teacher_id: "t1" }] };
  return null;
};

test("Б7 → PAY-DUE: «К оплате» is a calm tab next to «Должники»; the row within its term is blue with «до 07.11»; the debtors tab holds only debtors; the cards say each part", async () => {
  await atAllWidths("money-b.entry.tsx", paymentsServer(), async ({ page: firstPage, calls }, width) => {
    let page = firstPage;
    await page.evaluate(() => window.mount("payments", { role: "owner", org_role: "owner" }, { refresh: true, search: "bucket=debtors" }));
    await page.waitForSelector('[role="tab"]');
    const tabs = (await page.locator('[role="tab"]').allTextContents()).map(plain);
    assert.deepEqual(tabs.slice(0, 2), ["Должники 1", "К оплате 1"]);
    const debtCall = calls.find((c) => c.path === "/auth/org/payments/status");
    assert.match(debtCall.query, /bucket=debtors/);
    await page.waitForSelector('li:has-text("Иванов Иван")');
    // a phone (PAY-TAILS Б2.8): the compact row says «label · the server's sub-line · group» in one card; a table says the label and the sub-line under it
    assert.match(plain(await page.locator("ul").first().innerText()), width < 640 ? /Долг 600 000 сум просрочено 20 дней · 7-А Алгебра/ : /Долг 600 000 сум просрочено 20 дней/);
    assert.ok(!/Петров/.test(await page.textContent("body")), "the student within his term is not among the debtors");
    const sfx = width >= 640 ? "" : "-compact";      // a phone: ONE compact summary instead of the cards
    // a phone: the row of the summary is a block with a stretched link (the words stand beside the link, not in it)
    const spot = (key) => (sfx ? page.locator(`[data-testid="position-${key}${sfx}"]`).locator("xpath=..") : page.locator(`[data-testid="position-${key}"]`));
    assert.equal(plain(await spot("debt").innerText()).includes("600 000 сум"), true, "the red card is the debt only");
    assert.match(plain(await spot("due").innerText()), width >= 640 ? /^К оплате 300 000 сум 1 ученик · ближайший срок завтра, 07\.11/ : /^К оплате срок \d+ (дн|день|дня|дней) 300 000 сум 1$/);
    if (width === 375) {
      // R3 №13: the buttons of a row are ≥ 40 px on a phone
      const heights = await page.evaluate(() => ["button:has(+ *), li button", "a[data-testid=payment-row-statement]", "a[data-testid=money-row-statement]"].flatMap((sel) => [...document.querySelectorAll(sel)].filter((el) => el.offsetParent).map((el) => [el.textContent.trim().slice(0, 14) || el.getAttribute("aria-label") || sel, Math.round(el.getBoundingClientRect().height)])));
      const small = heights.filter(([, h]) => h < 40);
      assert.deepEqual(small, [], `touch targets under 40 px: ${JSON.stringify(small)}`);
    }
    await probe(page, "body", `debtors ${width}`);
    if (width === 1280) await page.screenshot({ path: path.join(SHOTS, "04-payments-debtors-1280.png") });
    // the router of the test does not move the address: the tab «К оплате» is opened by its own address, as a link does
    const other = await openPage(browser, "money-b.entry.tsx", paymentsServer(), { width, height: width === 375 ? 812 : 900 });
    await other.page.evaluate(() => window.mount("payments", { role: "owner", org_role: "owner" }, { refresh: true, search: "bucket=to_pay" }));
    page = other.page; // eslint-disable-line no-param-reassign
    await page.waitForSelector('li:has-text("Петров Пётр")');
    assert.match(plain(await page.textContent('[role="tab"][aria-selected="true"]')), /^К оплате 1$/);
    assert.match(other.calls.find((c) => c.path === "/auth/org/payments/status").query, /bucket=to_pay/);
    const chipText = plain(await page.locator('li:has-text("Петров Пётр")').innerText());
    assert.match(chipText, width < 640 ? /К оплате 300 000 сум до 07\.11 · 7-А Алгебра/ : /К оплате 300 000 сум до 07\.11/);
    assert.equal((chipText.match(/К оплате 300 000 сум/g) ?? []).length, 1, "said once");
    const chipColor = await page.evaluate(() => { const chip = document.querySelector('li [data-testid="pay-label"]'); return getComputedStyle(chip).color; });
    assert.ok(chipColor !== "rgb(185, 28, 28)" && chipColor !== "rgb(190, 18, 60)", `the chip within the term is not red/rose: ${chipColor}`);
    assert.equal(await page.locator('[data-testid="balance-note"]').count(), 0, "no second line with the same sum");
    assert.ok(!/Просрочено|просрочено/.test(await page.textContent("main, body")), "no «просрочено» on the tab «К оплате»");
    await probe(page, "body", `to pay ${width}`);
    await page.screenshot({ path: path.join(SHOTS, `05-payments-to-pay-${width}.png`) });
    await other.page.close();
  });
});

// Б7 (the red banner counts the debtors only): PAY-DUE 9.7 removed the notice - its absence is checked in tests/money2-fix10e-banner.test.cjs and tests/dom-paydue-part1.test.cjs

test("Б9: the repeated payment - the server's sentence as it is, the button is NOT off", async () => {
  const server = (request) => {
    if (request.method === "GET" && /memberships\/m1\/payments\/preview/.test(request.path)) {
      const base = require("./helpers/stage-numbers.cjs").toshmatovPreview(Number(/amount=(\d+)/.exec(request.query)?.[1]) || undefined);
      return { json: { ...base, warnings: [{ code: "payment_repeated", message: "Такая же оплата уже внесена сегодня в 10:15 — внести ещё одну?" }] } };
    }
    return null;
  };
  const { page } = await openPage(browser, "money-b.entry.tsx", server, { width: 1280, height: 900 });
  await page.evaluate(() => window.mount("till", { role: "owner", org_role: "owner" }, {}));
  await page.waitForSelector('[data-testid="payment-repeated"]');
  assert.equal(plain(await page.textContent('[data-testid="payment-repeated"]')), "Такая же оплата уже внесена сегодня в 10:15 — внести ещё одну?");
  assert.equal((await page.textContent('[data-testid="payment-plan"]')).includes("сегодня в 10:15") , true);
  assert.equal((plain(await page.textContent('[role="dialog"]')).match(/сегодня в 10:15/g) ?? []).length, 1, "said once");
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, "12-payment-repeated-1280.png") });
  await page.close();
});

test("Б9: the journal of the settings - closed by default, opens with the records of the server", async () => {
  const server = (request) => (request.path === "/auth/org/settings/payments/history" ? { json: { items: [
    { id: "1", at: "2026-11-06T05:15:00", actor_id: "u", actor_name: "Owner Иван", action: "billing_regime_changed", text: "Изменён способ оплаты: способ «Свой месяц у каждого ученика» → «Пакет уроков». Перейдут на новый способ 3 ученика: за первые 30 дней после перехода начислено 1 640 000 сум → 820 000 сум", details: { items_total: 1, items: [{ text: "Каримова Алия (с 01.11, на 30.11): долг 900 000 сум → 1 176 000 сум" }] } },
    { id: "2", at: "2026-11-05T09:00:00", actor_id: "u", actor_name: "Owner Иван", action: "centre_cancel_recalc_changed", text: "Перерасчёт за отмены центра: выключен → включён; действует на уроки с 05.11", details: {} },
  ] } } : null);
  for (const [width, height] of WIDTHS) {
    const { page, calls } = await openPage(browser, "money-b.entry.tsx", server, { width, height });
    await page.evaluate(() => window.mount("history", { role: "owner", org_role: "owner" }, {}));
    assert.equal(calls.length, 0, "nothing is asked until it is opened");
    await page.click('button:has-text("Журнал настроек оплат")');
    await page.waitForSelector('[data-testid="history-entry"]');
    const first = plain(await page.locator('[data-testid="history-entry"]').first().textContent());
    assert.match(first, /Способ оплаты.*06\.11\.2026 10:15 · Owner Иван.*Изменён способ оплаты/);
    await probe(page, "body", `history ${width}`);
    await page.screenshot({ path: path.join(SHOTS, `07-settings-journal-${width}.png`) });
    await page.close();
  }
});

test("R3 №5: the window of the mode asks the dry run with EXACTLY the body that is saved (mode AND accounting start together); №20: the error of saving is shown once", async () => {
  const body = { billing_day: 10, accounting_start_date: "2026-09-15", centre_cancel_recalc: true };
  const server = (request) => (request.method === "PUT" && request.path === "/auth/org/settings/payments" && isDry(request)
    ? { json: { dry_run: true, regime_impact: RF.MAIN, impact: { memberships_with_new_debt: 2, debt_delta: 140000 } } } : null);
  const { page, calls } = await openPage(browser, "money-b.entry.tsx", server, { width: 1280, height: 900 });
  await page.evaluate((b) => window.mount("regime", { role: "owner", org_role: "owner" }, { changes: { billing_day: 10 }, body: b }), body);
  await page.waitForSelector('[data-testid="regime-outcome"]');
  const dry = calls.filter((c) => c.method === "PUT" && isDry(c));
  assert.deepEqual(dry[0].body, body, "the preview body = the body of saving");
  assert.match(plain(await page.textContent('[data-testid="regime-start-impact"]')), /140 000 сум/, "the impact of the start of the accounting is shown too");
  await page.close();
});

test("R3 №19/20: the journal is read again when the settings are saved (the key of the page = `updated_at`); the error of saving is under the section only while the window is closed", () => {
  const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  assert.match(read("src/components/settings/payments-history.tsx"), /\}, \[open, nonce, refreshKey\]\);/);
  assert.match(read("src/app/owner/settings/page.tsx"), /<PaymentsHistory refreshKey=\{loaded\.updated_at \?\? ""\} \/>/);
  const page = read("src/app/owner/settings/page.tsx");
  // §90 п.3: while the window is open neither line stands under the section; an unknown outcome has its own line, a known failure the plain one
  assert.match(page, /\{state\.error && !state\.issued && !regimeOpen && state\.formError !== true && writeOutcomeUnknown\(state\.status\) && \(/);
  assert.match(page, /\{state\.error && !state\.issued && !regimeOpen && !\(state\.formError !== true && writeOutcomeUnknown\(state\.status\)\) && \(/);
  assert.match(page, /testId="settings-outcome-unknown"/);
});

test("R3 №11/12: a failed calculation of «сразу начислится» says so with «Повторить» (never «ничего не начислится»); several students - a row each and the total", async () => {
  let fail = true;
  const server = (request) => {
    if (request.method === "POST" && request.path === "/auth/org/groups/g2/students/bulk" && isDry(request)) {
      if (fail) return { status: 500, json: { detail: "boom" } };
      const one = (id, amount) => ({ student_id: id, billing: { pay_from: "2026-10-26", immediate: { amount, lessons: 14, text: "К оплате до 24.11: 300 000 сум (за 14 уроков)" } } });
      return { json: { students: [one("st9", 300000), one("st8", 300000)], immediate_total: { amount: 600000, lessons: 28, students: 2, text: "Всего к оплате до 24.11: 600 000 сум (за 28 уроков)" } } };
    }
    return null;
  };
  const { page } = await openDrawer(OWNER, server);
  await page.click('label:has-text("Ученик Второй")');
  await openTerms(page);
  await page.fill("#add-student-pay-from", "26.10.2026");
  await page.keyboard.press("Tab");
  await page.waitForSelector('[data-testid="pay-from-retry"]');
  const failed = plain(await page.textContent('[data-testid="summary-bar"]'));
  assert.match(failed, /Не удалось посчитать, сколько начислится сразу.*Повторить/);
  assert.equal(await page.locator('[data-testid="pay-from-immediate"]').count(), 0, "never «ничего не начислится» after a failure");
  assert.equal(await page.locator('[data-testid="summary-bar-sum"]').count(), 0, "no sum after a failure");
  assert.ok(!/Сразу платить не нужно/.test(failed), "a failure is not «nothing to pay»");
  assert.equal(await page.locator('[data-testid="enrol-submit"]').isDisabled(), true, "fix2 Э3: no answer of the probe - no save (the day could go for a student who only comes back: LEAVE_UNDO_NO_START)");
  fail = false;
  await page.click('[data-testid="pay-from-retry"]');
  await page.waitForSelector('[data-testid="summary-bar-sum"]');
  assert.equal(await page.locator('[data-testid="enrol-submit"]').isDisabled(), false, "the answer came - the save is on");
  assert.equal(plain(await page.textContent('[data-testid="summary-bar-sum"]')), "600 000 сум");
  await page.click('[data-testid="enrol-by-student-toggle"]');
  const rows = (await page.locator('[data-testid="enrol-by-student-row"]').allInnerTexts()).map(plain);
  assert.deepEqual(rows, ["Ученик Новый 300 000 сум", "Ученик Второй 300 000 сум"], "several students: a row each under «По ученикам»");
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, "10-pay-from-bulk-total-1280.png") });
  await page.close();
});

test("R3 №22: no flash of «Укажите дату» before the default of the server arrives", async () => {
  const { page } = await openDrawer(OWNER);
  await openTerms(page);
  assert.equal(await page.locator('[data-testid="enrol-why"]').count(), 0);
  assert.ok(!/Укажите дату/.test(await page.textContent('[role="dialog"]')), "no premature «Укажите дату»");
  await page.waitForFunction(() => !document.querySelector('[data-testid="enrol-submit"]').disabled);
  assert.equal(await page.locator('[data-testid="enrol-submit"]').isDisabled(), false);
  await page.close();
});

test("R3 №6/DOM → PAY-DUE 9.10: the header of a group - the red chip «Долг» and the BLUE «К оплате: M сум · N ученик» chip that leads to its filter; both from the server's `students` / `amount_total`", async () => {
  const GROUP = { id: "g1", name: "7-А Алгебра", status: "active", class_level: 7, teacher_id: "t1", teacher_name: "Каримова К.", max_students: 30, student_count: 2, students: [], price_current: { amount: 300000 }, lesson_type: "group", schedule: [] };
  const server = (request) => {
    if (request.path === "/auth/org/groups/g1") return { json: GROUP };
    return paymentsServer()(request);
  };
  const { page } = await openPage(browser, "money-b.entry.tsx", server, { width: 1280, height: 900 });
  await page.evaluate(() => window.mount("groupHeader", { role: "owner", org_role: "owner" }, { refresh: true }));
  await page.waitForSelector('[data-testid="group-due-chip"]', { timeout: 8000 });
  assert.equal(plain(await page.textContent('[data-testid="group-due-chip"]')), "К оплате 300 000 сум · 1 ученик");
  assert.match(plain(await page.textContent('[data-testid="group-debt-chip"]')), /^Долг 600 000 сум · 1 ученик$/);
  const look = (sel) => page.evaluate((s) => { const c = getComputedStyle(document.querySelector(s + " span")); return [c.backgroundColor, c.color]; }, sel);
  assert.deepEqual(await look('[data-testid="group-due-chip"]'), ["rgb(219, 234, 254)", "rgb(30, 58, 138)"], "accent-100 / accent-900, not red");
  assert.equal((await look('[data-testid="group-debt-chip"]'))[1], "rgb(190, 18, 60)", "rose-700");
  assert.match(await page.getAttribute('[data-testid="group-due-chip"]', "href"), /tab=payments&filter=due/);
  assert.match(await page.getAttribute('[data-testid="group-debt-chip"]', "href"), /tab=payments&filter=debt/);
  await page.screenshot({ path: path.join(SHOTS, "08-group-header-chips-1280.png") });
  await page.close();
});

// ── Обход stage (RB): Д1, Д3, Д4, Д5, З4 in a real DOM ──────────────────────────────────────────────────────────────────
const { touchTargets } = require("./helpers/layout-probe.cjs");
const small = (page, scope = "body") => page.evaluate(touchTargets, scope);

test("RB Д1 (REGIME-PREVIEW): the window of the mode says «Долг изменится …» only when the start of the accounting moves debt too; a switch of the mode alone has NO debt / advance footer", async () => {
  const run = async (impact) => {
    const { page } = await openPage(browser, "money-b.entry.tsx", (r) => (r.method === "PUT" && isDry(r) ? { json: { dry_run: true, regime_impact: RF.MAIN, impact } } : null), { width: 1280, height: 900 });
    await page.evaluate(() => window.mount("regime", { role: "owner", org_role: "owner" }, { changes: { billing_day: 10 } }));
    await page.waitForSelector('[data-testid="regime-outcome"]');
    const lines = await page.locator('[data-testid="regime-start-impact"]').count();
    const text = lines ? plain(await page.textContent('[data-testid="regime-start-impact"]')) : "";
    const rows = await page.locator('[data-testid="whatif-row"]').count();
    await page.close();
    return { text, lines, rows };
  };
  const zero = { memberships_with_new_debt: 0, debt_delta: 0, memberships_with_changed_advance: 0, advance_delta: 0 };
  const moving = { memberships_with_new_debt: 2, debt_delta: 110000, memberships_with_changed_advance: 1, advance_delta: 290000 };
  const a = await run(moving);
  assert.match(a.text, /Долг изменится у 2 учеников: \+110 000 сум/);
  assert.match(a.text, /Аванс изменится у 1 ученика: \+290 000 сум/);
  const b = await run(zero);
  assert.equal(b.lines, 0, "nothing moves: no line");
  assert.equal(b.rows, 0, "no table of debt rows in the window of the mode");
  await atAllWidths("money-b.entry.tsx", (r) => (r.method === "PUT" && isDry(r) ? { json: { dry_run: true, regime_impact: RF.MAIN, impact: moving } } : null), async ({ page }, width) => {
    await page.evaluate(() => window.mount("regime", { role: "owner", org_role: "owner" }, { changes: { billing_day: 10 } }));
    await page.waitForSelector('[data-testid="regime-start-impact"]');
    await page.waitForTimeout(600);
    await probe(page, '[role="dialog"]', `regime footer ${width}`);
  }, "RBfix-07-regime-footer");
});

test("RB Д3: «Оплата с» = today and a lesson today - the window says «К оплате до …» (the words of the server) whenever the server sent it (no sentence when it sent none)", async () => {
  const dry = (billing) => (request) => (request.method === "POST" && request.path === "/auth/org/groups/g2/students/bulk" && isDry(request)
    ? { json: { group_id: "g2", dry_run: true, added: 1, skipped: 0, students: [{ student_id: "st9", billing }] } } : null);
  const today = { pay_from: "2026-11-09", explicit: false, default_pay_from: "2026-11-09", first_lesson: "2026-11-09", text: "x" };
  let ctx = await openDrawer(OWNER, dry({ ...today, immediate: { amount: 350000, lessons: 7, text: "К оплате до 24.11: 350 000 сум (за 7 уроков)" } }));
  await ctx.page.waitForSelector('[data-testid="summary-bar-sum"]');
  assert.equal(plain(await ctx.page.textContent('[data-testid="summary-bar-sum"]')), "350 000 сум");
  await openTerms(ctx.page);
  assert.equal(await ctx.page.inputValue("#add-student-pay-from"), "09.11.2026", "the default day, not a changed one");
  await ctx.page.waitForTimeout(600);   // the form settles: every probe it will send is in the list
  const probesSent = ctx.calls.filter((c) => isDry(c) && /students\/bulk$/.test(c.path));
  assert.ok(probesSent.length >= 1, "the bar came from a probe");
  assert.ok(probesSent.every((c) => c.body.pay_from === undefined || c.body.pay_from === "2026-11-09"), "a probe sends no day or the shown one, never another");
  await ctx.page.close();
  ctx = await openDrawer(OWNER, dry(today));
  await openTerms(ctx.page);
  await ctx.page.waitForTimeout(900);
  assert.equal(await ctx.page.locator('[data-testid="summary-bar-sum"], [data-testid="pay-from-immediate"]').count(), 0, "nothing charged now: no sum, no «ничего не начислится» on the default day");
  // the default day (9 November) is AHEAD of today (6 November): the muted line says when the charge starts - the day of the server (Money-2 fix 11, F10)
  assert.equal(plain(await ctx.page.textContent('[data-testid="summary-bar-idle"]')), "Начисление с 9 ноября");
  // the same answer for a day in the past: THERE the window says that nothing is to be paid at once
  await ctx.page.fill("#add-student-pay-from", "05.11.2026"); await ctx.page.keyboard.press("Tab");
  await ctx.page.waitForSelector('[data-testid="summary-bar-idle"]');
  assert.equal(plain(await ctx.page.textContent('[data-testid="summary-bar-idle"]')), "Сразу платить не нужно");
  await ctx.page.close();
});

test("RB Д4: on 375 every tap target is ≥ 40 px - header chips of a group, filters of the payments tab, «Все классы», the tabs of the settings, «Меньше/Больше»", async () => {
  const phone = { width: 375, height: 812 };
  const GROUP = { id: "g1", name: "7-А Алгебра", status: "active", class_level: 7, teacher_id: "t1", teacher_name: "Каримова К.", max_students: 30, student_count: 2, students: [], price_current: { amount: 300000 }, lesson_type: "group", schedule: [] };
  const groupServer = (request) => {
    if (request.path === "/auth/org/groups/g1") return { json: GROUP };
    return paymentsServer()(request);
  };
  // 1. the header of a group
  let ctx = await openPage(browser, "money-b.entry.tsx", groupServer, phone);
  await ctx.page.evaluate(() => window.mount("groupHeader", { role: "owner", org_role: "owner" }, { refresh: true }));
  await ctx.page.waitForSelector('[data-testid="group-due-chip"]', { timeout: 8000 });
  assert.deepEqual(await small(ctx.page, '[data-testid="group-money-chips"]'), [], "header chips");
  await probe(ctx.page, "body", "group header 375");
  await ctx.page.screenshot({ path: path.join(SHOTS, "RBfix-01-group-header-chips-375.png") });
  await ctx.page.close();
  // 2. the filters of the tab «Оплаты» of the group
  ctx = await openPage(browser, "money-b.entry.tsx", paymentsServer(), phone);
  await ctx.page.evaluate(() => window.mount("groupPayments", { role: "owner", org_role: "owner" }, { refresh: true }));
  await ctx.page.waitForSelector('[data-testid="payments-filter-all"]', { timeout: 8000 });
  assert.deepEqual(await small(ctx.page, '[role="group"][aria-label="Фильтр учеников"]'), [], "filters");
  const boxes = await ctx.page.evaluate(() => [...document.querySelectorAll('[role="group"] button')].map((b) => { const r = b.getBoundingClientRect(); return [r.top, r.bottom]; }));
  for (let i = 1; i < boxes.length; i += 1) if (boxes[i][0] > boxes[i - 1][0] + 5) assert.ok(boxes[i][0] - boxes[i - 1][1] >= 9.5, "the tap zones of wrapped rows do not overlap");
  await ctx.page.screenshot({ path: path.join(SHOTS, "RBfix-02-group-payments-filters-375.png") });
  await ctx.page.close();
  // 3. the header of «Оплаты»
  ctx = await openPage(browser, "money-b.entry.tsx", paymentsServer(), phone);
  await ctx.page.evaluate(() => window.mount("payments", { role: "owner", org_role: "owner" }, { refresh: true }));
  await ctx.page.waitForSelector('[role="tab"]');
  assert.deepEqual((await small(ctx.page, "body")).filter((t) => /Поступления|Цены групп|Остатки/.test(t)), [], "the links of the header");
  await ctx.page.close();
  // 4. «Все классы» in the add window
  ctx = await openPage(browser, "money-b.entry.tsx", drawerServer(), phone);
  await ctx.page.evaluate(() => window.mount("addDrawer", { role: "owner", org_role: "owner" }, { summary: { accountingStart: "2026-09-01" }, refresh: false }));
  await ctx.page.waitForSelector('button:has-text("Все классы")');
  assert.deepEqual((await small(ctx.page, '[role="dialog"]')).filter((t) => /Все классы/.test(t)), []);
  await ctx.page.screenshot({ path: path.join(SHOTS, "RBfix-03-add-student-all-classes-375.png") });
  await ctx.page.close();
  // 5. the stepper of the group form
  ctx = await openPage(browser, "money-b.entry.tsx", () => null, phone);
  await ctx.page.evaluate(() => window.mount("groupCreate", { role: "owner", org_role: "owner" }, {}));
  await ctx.page.waitForSelector('button[aria-label="Больше"]');
  assert.deepEqual((await small(ctx.page, '[role="dialog"]')).filter((t) => /^(Меньше|Больше)/.test(t)), []);
  await ctx.page.screenshot({ path: path.join(SHOTS, "RBfix-04-group-create-stepper-375.png") });
  await ctx.page.close();
  // 6. the tabs of the settings
  ctx = await openPage(browser, "money-b.entry.tsx", () => null, phone);
  await ctx.page.evaluate(() => window.mount("settings", { role: "owner", org_role: "owner" }, {}));
  await ctx.page.waitForSelector('nav[aria-label="Разделы настроек"]', { timeout: 8000 });
  assert.deepEqual(await small(ctx.page, 'nav[aria-label="Разделы настроек"]'), [], "settings tabs");
  await ctx.page.screenshot({ path: path.join(SHOTS, "RBfix-05-settings-tabs-375.png") });
  await ctx.page.close();
});

test("RB Д5: the calendar icon of the price window stands INSIDE the date field (as in the payment window)", async () => {
  for (const [width, height] of WIDTHS) {
    const { page } = await openPage(browser, "money-b.entry.tsx", priceServer, { width, height });
    await page.evaluate(() => window.mount("priceDialog", { role: "owner", org_role: "owner" }, {}));
    await page.waitForSelector("#group-price-from");
    const geo = await page.evaluate(() => {
      const input = document.querySelector("#group-price-from").getBoundingClientRect();
      const icon = document.querySelector("#group-price-from").parentElement.querySelector("button, svg").getBoundingClientRect();
      return { inputRight: input.right, inputLeft: input.left, iconRight: icon.right, iconLeft: icon.left };
    });
    assert.ok(geo.iconLeft >= geo.inputLeft && geo.iconRight <= geo.inputRight + 0.5, `${width}: the icon is inside the field ${JSON.stringify(geo)}`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SHOTS, `RBfix-06-price-window-date-${width}.png`) });
    await page.close();
  }
});

test("RB Д4 (остаток): on 375 the buttons of the groups block of a student and the price field are ≥ 40 px", async () => {
  const phone = { width: 375, height: 812 };
  let ctx = await openPage(browser, "money.entry.tsx", () => null, phone);
  await ctx.page.evaluate(() => window.mount("studentGroups", { role: "owner", org_role: "owner" }, { moneyRight: true }));
  await ctx.page.waitForSelector('button:has-text("Зачислить в группу")');
  assert.deepEqual(await small(ctx.page, "body"), [], "groups block");
  await ctx.page.screenshot({ path: path.join(SHOTS, "RBfix-08-student-groups-buttons-375.png") });
  await ctx.page.close();
  ctx = await openPage(browser, "money-b.entry.tsx", priceServer, phone);
  await ctx.page.evaluate(() => window.mount("priceDialog", { role: "owner", org_role: "owner" }, {}));
  await ctx.page.waitForSelector("#group-price-amount");
  await ctx.page.waitForTimeout(600);      // the window fades in (scale)
  assert.deepEqual((await small(ctx.page, '[role="dialog"]')).filter((t) => !/Закрыть|Отмена|Сохранить/.test(t)), [], "price window fields");
  await ctx.page.screenshot({ path: path.join(SHOTS, "RBfix-09-price-field-375.png") });
  await ctx.page.close();
});
