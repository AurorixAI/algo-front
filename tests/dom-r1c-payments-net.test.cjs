// READY-1 ALGO-79 step Э (R1C_PAYMENTS_SPEC 10.1-10.6): the NETWORK of the screen «Оплаты» in a real browser (headless Chromium).  What the screen sends is counted by KIND and the number is
// written in the test: the summary, the list (limit 50) and the one-row reads of the fallback (limit=1), with `fresh=1` after the screen's own write; a busy 503 is asked THREE times more after
// `Retry-After` (ALGO-79 12.3), the fourth refusal is ONE line (after the screen's own write: what was done + «Список пока не обновился», the rows muted and their actions off, 12.1-12.2) and the numbers and rows stay.  The shell (the sidebar) is mounted beside the page - it asks for the summary on entry.
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const os = require("node:os");
const { execFileSync } = require("node:child_process");
const { launch, openPage } = require("./helpers/dom-page.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { fixture } = require("./helpers/dom-answers.cjs");
const { toshmatovPreview } = require("./helpers/stage-numbers.cjs");
const X = require("./helpers/paydue-fixture.cjs");

const root = path.join(__dirname, "..");
let browser;
test.before(async () => {
  const css = path.join(fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), "algo-css-")), "tw.css");
  execFileSync(process.execPath, [path.join(root, "node_modules", "tailwindcss", "lib", "cli.js"), "-i", path.join(root, "src", "app", "globals.css"), "-o", css], { cwd: root, stdio: "pipe" });
  process.env.DOM_CSS = css;
  browser = await launch();
});
test.after(async () => { await browser.close(); });

const OWNER = { role: "owner", org_role: "owner" };
const plain = (text) => (text ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const until = async (check, what, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (check()) return; await new Promise((r) => setTimeout(r, 40)); } assert.fail(`waited for: ${what}`); };
const settle = (ms = 900) => new Promise((r) => setTimeout(r, ms));

const LONG_NAME_OF_WORLD = "Абдурахмонов-Мухаммедалиев Шахзодбек Нурмухаммадович";
const PAYER = { ...X.LOLA, membership_id: "m1", student_name: "Тошматов Бобур" };
const TAB_COUNTS = { debtors: { students: 2, rows: 2 }, to_pay: { students: 3, rows: 3 }, expiring: { students: 1, rows: 1 }, active: { students: 7, rows: 7 }, paused: { students: 0, rows: 0 }, advance: { students: 4, rows: 4 } };

/** The kinds of requests of this screen, by what they are: the summary, the list (limit 50), the one-row reads of the fallback (limit=1). */
const kinds = (calls) => {
  const status = calls.filter((c) => c.method === "GET" && c.path === "/auth/org/payments/status");
  return {
    summary: calls.filter((c) => c.method === "GET" && c.path === "/auth/org/payments/summary"),
    list: status.filter((c) => /limit=50/.test(c.query)),
    ones: status.filter((c) => /limit=1(&|$)/.test(c.query)),
    posts: calls.filter((c) => c.method === "POST" && /\/memberships\/m1\/payments$/.test(c.path) && !/dry_run/.test(c.query)),
  };
};
const count = (calls) => { const k = kinds(calls); return { summary: k.summary.length, list: k.list.length, ones: k.ones.length, fresh: [...k.summary, ...k.list].filter((c) => /(^|&)fresh=1(&|$)/.test(c.query)).length }; };

/** The server of the screen; `world` is changed by the test (a counter of refusals, the flag of `tab_counts`, a payment made). */
function makeServer(world) {
  world.paid = false;
  return (request) => {
    const q = new URLSearchParams(request.query);
    if (request.path === "/auth/org/payments/summary") {
      world.summaryCalls = (world.summaryCalls ?? 0) + 1;
      if ((world.summaryRefusals ?? 0) > 0 && (!world.refuseAfterPay || world.paid)) { world.summaryRefusals -= 1; return { status: 503, headers: { "retry-after": "1" }, json: { detail: "Сервис занят, повторите через несколько секунд", code: "server_busy" } }; }
      return { json: world.paid ? { ...X.SUMMARY, debt_total: 3480000, debtors: 11, buckets: { ...X.SUMMARY.buckets, debtors: 11 } } : X.SUMMARY };
    }
    if (request.path === "/auth/org/payments/status") {
      const bucket = q.get("bucket");
      const isList = q.get("limit") === "50";
      if (isList && (world.listRefusals ?? 0) > 0 && (!world.refuseAfterPay || world.paid) && (!world.refuseBucket || world.refuseBucket === bucket)) { world.listRefusals -= 1; return { status: 503, headers: { "retry-after": "1" }, json: { detail: "Сервис занят, повторите через несколько секунд", code: "server_busy" } }; }
      const page = X.statusPage(request.query);
      if (bucket === "debtors" && isList) page.items = world.paid ? [X.LOLA] : [world.longName ? { ...PAYER, student_name: LONG_NAME_OF_WORLD } : PAYER, X.LOLA];
      const narrowed = q.get("group_id") || q.get("teacher_id");
      if (narrowed && isList) page.tab_counts = world.noTabCounts ? null : TAB_COUNTS;
      if (!narrowed) page.tab_counts = null;
      if (narrowed && !isList) page.students = { debtors: 2, to_pay: 3, expiring: 1, active: 7, advance: 4, paused: 0 }[bucket] ?? 0;
      return { json: page };
    }
    if (request.path === "/auth/org/groups") return { json: [{ id: "g1", name: "Математика 7", teacher_id: "t1" }] };
    if (request.path === "/auth/org/members") return { json: [{ user_id: "t1", org_role: "teacher", first_name: "Карим", last_name: "Каримов" }] };
    if (request.method === "GET" && request.path === "/auth/org/memberships/m1/payments/preview") return { json: toshmatovPreview(Number(/amount=(\d+)/.exec(request.query)?.[1]) || null) };
    if (request.method === "POST" && request.path === "/auth/org/memberships/m1/payments") {
      if (/dry_run=true/.test(request.query)) return { json: { ...fixture("e1_create_300000"), dry_run: true } };
      world.paid = true;
      return { status: 201, json: fixture("e1_create_300000") };
    }
    return null;
  };
}
async function open(world, { width = 1280, height = 900, search = "bucket=debtors", name = "paymentsShell" } = {}) {
  const ctx = await openPage(browser, "paydue.entry.tsx", makeServer(world), { width, height });
  await ctx.page.evaluate(([n, user, props]) => window.mount(n, user, props), [name, OWNER, { search }]);
  return ctx;
}
async function pay(page) {
  await page.getByRole("button", { name: /Внести оплату/ }).first().click();
  await page.waitForSelector("#payment-amount");
  await page.fill("#payment-amount", "300000");
  await page.click('[data-testid="payment-methods"] >> text=Наличные');
  await page.waitForFunction(() => !document.querySelector('button[form="payment-form"]')?.disabled);
  await page.click('button[form="payment-form"]');
}
/** The filter «преподаватель / группа»: the pill opens the panel, the teacher is a row of it. */
async function pickTeacher(page) {
  await page.getByRole("button", { name: /Математика 7|Все ученики/ }).first().click();
  await page.getByRole("group", { name: "Фильтр по преподавателю и группе" }).getByRole("button", { name: /Каримов/ }).first().click();
}
const tabsText = async (page) => plain(await page.locator('[role="tablist"]').first().innerText());

// ── 10.1: opening «Оплаты» is ONE summary and ONE list ─────────────────────────────────────────────────────────────

test("10.1: opening «Оплаты» (the shell and the page): summary 1, list 1, one-row reads 0 - not two summaries", async () => {
  const world = {};
  const { page, calls } = await open(world);
  await page.waitForSelector('[data-testid="payments-position"]');
  await page.waitForSelector('[data-testid="pay-label"]');
  await settle();
  assert.deepEqual(count(calls), { summary: 1, list: 1, ones: 0, fresh: 0 });
  await page.close();
});

// ── 10.2: the tab counts of a filter come WITH the list ────────────────────────────────────────────────────────────

test("10.2: a group filter on opening: ONE list (with `tab_counts`), the tabs show its `students`, NO one-row reads; a search and a change of the filter add one list each and none of the six", async () => {
  const world = {};
  const { page, calls } = await open(world, { search: "bucket=debtors&group_id=g1" });
  await page.waitForSelector('[data-testid="pay-label"]');
  await page.waitForFunction(() => /Должники 2/.test(document.querySelector('[role="tablist"]').innerText));
  await settle();
  assert.deepEqual(count(calls), { summary: 1, list: 1, ones: 0, fresh: 0 });
  assert.match(await tabsText(page), /Должники 2.*К оплате 3.*Заканчивается оплата 1.*Без долга 7.*Аванс 4/);
  // a search inside the filter: one list more, the counts stay the server's (the search does not narrow them)
  await page.getByPlaceholder(/Поиск|Найти|ученик/i).first().fill("Лола");
  await until(() => count(calls).list === 2, "the list of the search");
  await settle(500);
  assert.deepEqual(count(calls), { summary: 1, list: 2, ones: 0, fresh: 0 });
  assert.ok(kinds(calls).list.every((c) => /group_id=g1/.test(c.query)), "the filter is in every list");
  assert.match(await tabsText(page), /К оплате 3/);
  // a change of the filter (the teacher): one list more with `teacher_id`, still none of the six
  await pickTeacher(page);
  await until(() => kinds(calls).list.some((c) => /teacher_id=t1/.test(c.query)), "the list of the teacher");
  await settle(500);
  assert.deepEqual(count(calls), { summary: 1, list: 3, ones: 0, fresh: 0 });
  await page.close();
});

test("10.2 fallback: `tab_counts: null` for a filter -> the former six one-row reads, once per filter (a search does not ask them again, another filter does), the tabs show their `students`", async () => {
  const world = { noTabCounts: true };
  const { page, calls } = await open(world, { search: "bucket=debtors&group_id=g1" });
  await page.waitForSelector('[data-testid="pay-label"]');
  await page.waitForFunction(() => /Должники 2[\s\S]*Аванс 4/.test(document.querySelector('[role="tablist"]').innerText));
  await settle();
  assert.deepEqual(count(calls), { summary: 1, list: 1, ones: 6, fresh: 0 });
  await page.getByPlaceholder(/Поиск|Найти|ученик/i).first().fill("Лола");
  await until(() => count(calls).list === 2, "the list of the search");
  await settle(500);
  assert.deepEqual(count(calls), { summary: 1, list: 2, ones: 6, fresh: 0 });
  await pickTeacher(page);
  await until(() => count(calls).ones === 12, "the six reads of the new filter");
  await settle(500);
  assert.deepEqual(count(calls), { summary: 1, list: 3, ones: 12, fresh: 0 });
  assert.ok(kinds(calls).ones.slice(6).every((c) => /teacher_id=t1/.test(c.query)), "the six of the new filter carry it");
  await page.close();
});

// ── 10.3: after the screen's OWN write ─────────────────────────────────────────────────────────────────────────────

test("10.3: a payment from the screen: ONE write, then ONE list and ONE summary, both `fresh=1` (no filter); the numbers are the new ones", async () => {
  const world = {};
  const { page, calls } = await open(world);
  await page.waitForSelector('[data-testid="pay-label"]');
  await settle();
  const before = count(calls);
  assert.deepEqual(before, { summary: 1, list: 1, ones: 0, fresh: 0 });
  await pay(page);
  await until(() => count(calls).fresh >= 2, "the reads after the payment");
  await settle();
  assert.equal(kinds(calls).posts.length, 1, "one write");
  assert.deepEqual(count(calls), { summary: 2, list: 2, ones: 0, fresh: 2 });
  assert.ok(/fresh=1/.test(kinds(calls).summary[1].query) && /fresh=1/.test(kinds(calls).list[1].query));
  await page.waitForFunction(() => /3 480 000/.test(document.body.innerText.replace(/[\s\u00a0\u202f]+/g, " ")));
  await page.close();
});

test("10.3: a payment under a group filter: ONE list (the tab counts inside it) and ONE summary, both fresh - not the eight reads of before", async () => {
  const world = {};
  const { page, calls } = await open(world, { search: "bucket=debtors&group_id=g1" });
  await page.waitForSelector('[data-testid="pay-label"]');
  await settle();
  await pay(page);
  await until(() => count(calls).fresh >= 2, "the reads after the payment");
  await settle();
  assert.deepEqual(count(calls), { summary: 2, list: 2, ones: 0, fresh: 2 });
  await page.close();
});

// ── 10.4 / 12: a busy server ──────────────────────────────────────────────────────────────────────────────────────

test("12.3: the summary refused THREE times with Retry-After: three quiet repeats, the fourth read brings the numbers, no line", async () => {
  const world = { summaryRefusals: 3 };
  const { page, calls } = await open(world);
  await page.waitForSelector('[data-testid="pay-label"]');
  await page.waitForSelector('[data-testid="position-debt"]', { timeout: 12000 });
  await settle();
  assert.equal(count(calls).summary, 4, "the refusal and the THREE repeats (the shell and the page share the request)");
  assert.equal(await page.locator('[data-testid="server-busy"]').count(), 0);
  await page.close();
});

test("12.1-12.3: the summary refused FOUR times after a payment: the line says what was done, the summary is marked and muted, the rows are alive; «Обновить сводку» asks once and all goes", async () => {
  const world = { summaryRefusals: 4, refuseAfterPay: true };
  const { page, calls } = await open(world);
  await page.waitForSelector('[data-testid="position-debt"]');
  const debtBefore = plain(await page.locator('[data-testid="position-debt"]').innerText());
  await pay(page);
  await page.waitForSelector('[data-testid="server-busy"]', { timeout: 12000 });
  await settle(300);
  assert.equal(count(calls).summary, 1 + 4, "the first read, the refusal, the THREE repeats - nothing more");
  assert.equal(plain(await page.locator('[data-testid="server-busy"]').innerText()), "Оплата внесена. Сводка пока не обновилась — сервер занят Обновить сводку");
  assert.equal(await page.locator('[data-testid="server-busy"]').count(), 1, "one line");
  assert.equal(plain(await page.locator('[data-testid="summary-stale"]').innerText()), "Показаны данные до вашего изменения", "the summary carries the mark");
  assert.equal(await page.locator('[data-testid="list-stale"]').count(), 0, "the list was read: no mark on its rows");
  assert.ok(!/Сервис занят/.test(plain(await page.locator("body").innerText())), "the server's text is not shown");
  assert.equal(plain(await page.locator('[data-testid="position-debt"]').innerText()), debtBefore, "the numbers did not vanish");
  await page.getByRole("button", { name: "Обновить сводку" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="server-busy"]') && !document.querySelector('[data-testid="summary-stale"]'));
  assert.equal(count(calls).summary, 6, "«Обновить сводку» asks once");
  assert.equal(count(calls).fresh >= 3, true, "…and with fresh=1: it is the read after the own write");
  await page.waitForFunction(() => /3 480 000/.test(document.body.innerText.replace(/[\s\u00a0\u202f]+/g, " ")));
  await page.close();
});

test("12.1-12.2: the LIST refused four times after a payment: «Оплата внесена. Список пока не обновился…», the rows muted and their actions DISABLED, «Обновить список» asks once, the state goes", async () => {
  const world = { listRefusals: 4, refuseAfterPay: true };
  const { page, calls } = await open(world);
  await page.waitForSelector('[data-testid="pay-label"]');
  const rows = await page.locator('[data-testid="pay-label"]').count();
  await pay(page);
  await page.waitForSelector('[data-testid="server-busy"]', { timeout: 12000 });
  await settle(300);
  assert.equal(count(calls).list, 1 + 4, "the first read, the refusal, the THREE repeats");
  assert.equal(plain(await page.locator('[data-testid="server-busy"]').innerText()), "Оплата внесена. Список пока не обновился — сервер занят Обновить список");
  assert.equal(plain(await page.locator('[data-testid="list-stale"]').innerText()), "Показаны данные до вашего изменения");
  assert.equal(await page.locator('[data-testid="pay-label"]').count(), rows, "the rows stayed");
  // the actions of the rows are off for real (`disabled`), not only grey
  const pays = page.getByRole("button", { name: /Внести оплату/ });
  assert.ok(await pays.count() >= 1);
  for (let i = 0; i < await pays.count(); i += 1) assert.equal(await pays.nth(i).isDisabled(), true, `«Внести» of row ${i}`);
  const menus = page.getByRole("button", { name: /^Действия:/ });
  for (let i = 0; i < await menus.count(); i += 1) assert.equal(await menus.nth(i).isDisabled(), true, `«⋯» of row ${i}`);
  assert.equal(await page.locator("#payment-amount").count(), 0, "no second window opened");
  await page.getByRole("button", { name: "Обновить список" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="server-busy"]') && !document.querySelector('[data-testid="list-stale"]'));
  assert.equal(count(calls).list, 6, "«Обновить список» asks once");
  assert.equal(count(calls).fresh >= 3, true, "…with fresh=1");
  assert.equal(await page.getByRole("button", { name: /Внести оплату/ }).first().isEnabled(), true, "the actions are back");
  await page.close();
});

test("12.1: the list refused WITHOUT an own write (the tab «К оплате» on opening): «Не удалось обновить список — сервер занят» · «Обновить список», no «Оплата внесена», nothing marked", async () => {
  const world = { listRefusals: 4, refuseBucket: "to_pay" };
  const { page, calls } = await open(world, { search: "bucket=to_pay" });
  await page.waitForSelector('[data-testid="server-busy"]', { timeout: 12000 });
  assert.equal(plain(await page.locator('[data-testid="server-busy"]').innerText()), "Не удалось обновить список — сервер занят Обновить список");
  assert.equal(await page.locator('[data-testid="list-stale"]').count(), 0);
  assert.equal(count(calls).list, 4, "the refusal and the THREE repeats");
  await page.getByRole("button", { name: "Обновить список" }).click();
  await page.waitForFunction(() => !document.querySelector('[data-testid="server-busy"]'));
  await page.close();
});

test("12.2: the stale list at 1280 and 375 (usual and long names) and the plain line without an own write at 375: one line, the mark over the rows, nothing leaves its box", async () => {
  const shot = async (page, name) => { if (process.env.R1C_SHOTS) await page.screenshot({ path: path.join(process.env.R1C_SHOTS, name), fullPage: false }); };
  for (const [width, height] of [[1280, 900], [375, 812]]) {
    for (const long of [false, true]) {
      const world = { listRefusals: 4, refuseAfterPay: true, longName: long };
      const { page } = await open(world, { width, height, name: "payments" });
      await page.waitForSelector('[data-testid="pay-label"]');
      await pay(page);
      await page.waitForSelector('[data-testid="server-busy"]', { timeout: 12000 });
      await page.waitForSelector('[data-testid="list-stale"]');
      const probe = await page.evaluate(layoutProbe, "body");
      assert.deepEqual(probe.bad, [], `${width}${long ? " long" : ""}: ${probe.bad.join(" | ")}`);
      assert.ok(probe.scroll <= 0, `${width}${long ? " long" : ""}: sideways scroll ${probe.scroll}`);
      await shot(page, `payments-busy-${width}${long ? "-long" : ""}.png`);
      await page.close();
    }
  }
  const world = { listRefusals: 4, refuseBucket: "to_pay" };
  const { page } = await open(world, { width: 375, height: 812, name: "payments", search: "bucket=to_pay" });
  await page.waitForSelector('[data-testid="server-busy"]', { timeout: 12000 });
  const probe = await page.evaluate(layoutProbe, "body");
  assert.deepEqual(probe.bad, [], probe.bad.join(" | "));
  assert.ok(probe.scroll <= 0);
  await shot(page, "payments-busy-noaction-375.png");
  await page.close();
});
