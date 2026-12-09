// LEDGER-FREEZE, fix after the walk of stage (10.12), screens Э1-Э4: a long label of a confirm button reads whole on 375 (Э1: every window of release 2 and its neighbours with a seven-digit sum);
// the toast of a partly saved weekly lesson does not cover «Сохранить урок» (Э2); the part «k × price» of the row «Новые уроки» is not torn off (Э3); the plaque «месяц закрыт» and its link are in view (Э4).
// Real browser (headless Chromium, the CSS of the project); every word and number is the server's (143); no click under a stopped clock (198).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { start, plain, conflict, root } = require("./helpers/money1-v.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { assertButtonsFit } = require("./helpers/button-fit.cjs");
const F = require("./helpers/money2-fixture.cjs");
const X = require("./helpers/paydue-fixture.cjs");

require("./helpers/money1-env.cjs");
const SHOTS = path.join(root, "..", "artifacts", "design-ledger-freeze", "shots");
const WANT_SHOTS = Boolean(process.env.LEDGER_SHOTS);
let browser;
test.before(async () => { browser = await start(); if (WANT_SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
test.after(async () => { await browser.close(); });

const NB = "\u00a0";
const sum = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, NB) + NB + "сум";
const OWNER = { role: "owner", org_role: "owner" };
const isDry = (request) => /dry_run/.test(request.query);
const shot = async (page, name, width) => {
  if (!WANT_SHOTS) return;
  await page.waitForTimeout(350);
  await page.screenshot({ path: path.join(SHOTS, `S-${name}-${width}.png`) });
};
async function mount(entry, name, answer, { width = 375, user = OWNER, props = {}, today = null } = {}) {
  const run = await openPage(browser, entry, answer, { width, height: width === 375 ? 812 : 900, today });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [name, user, props]);
  return run;
}
const label = async (page, selector) => plain(await page.locator(selector).first().textContent());

const REASON = "Возврат 21.11 больше, чем положено после изменения";
function issued({ total = 1000000, name = "Иванов Иван" } = {}) {
  return {
    title: `Появится долг ${sum(total)}`,
    lines: [{ membershipId: "m1", sourceMembershipId: "m1", outflowId: "o1", studentId: "st1", name, kind: "refund", kindText: "возврат", date: "2026-11-21", amount: total, debt: total, reasonText: REASON }],
    debts: [{ membershipId: "m1", debt: total }], total, students: 1, text: `Появится долг ${sum(total)}`,
  };
}
const BIG = 1000000;
/** The inventory of Э1: every confirm button of a window of release 2 and of its neighbours that can carry a long label (the sum of seven digits, the words «и подтвердить долг»). */
const SEEN = [];
const check = async (run, where, expectLong = null) => {
  const facts = await assertButtonsFit(run.page, `375 ${where}`);
  const main = facts.filter((f) => f.label.length > 0).sort((a, b) => b.label.length - a.label.length)[0];
  SEEN.push({ where, label: main.label, lines: main.lines, height: main.height });
  if (expectLong) assert.match(main.label.replace(/ /g, " "), expectLong, `${where}: the longest label`);
  return facts;
};

const priceImpact = { students_following: 3, students_with_override: 0, stale_payroll_sheets: 0, stale_sheets: [], money: null, warnings: [], correction: null };

test("Э1 цена группы (375): «Сохранить цену 1 000 000 сум и подтвердить долг» is read whole - the label wraps onto two lines INSIDE the button, centred", async () => {
  const server = (request) => request.method === "PUT" && request.path === "/auth/org/groups/g1/price" && isDry(request) ? { json: { dry_run: true, impact: priceImpact, issued: issued() } } : null;
  const run = await mount("money-v.entry.tsx", "groupPrice", server);
  await run.page.waitForSelector("#group-price-amount");
  await run.page.fill("#group-price-amount", "1 000 000");
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  const facts = await check(run, "цена группы", /^Сохранить цену 1 000 000 сум и подтвердить долг$/);
  const save = facts.find((f) => /подтвердить долг/.test(f.label));
  assert.ok(save.lines >= 2, `the long label does not fit one line - it wraps (${save.lines} lines), it is not cut`);
  assert.ok(Math.abs(save.leftGap - save.rightGap) <= 2, `the text is centred in the button (${save.leftGap} / ${save.rightGap})`);
  await shot(run.page, "E1-group-price", 375);
  await run.page.close();
});

test("Э1 цена группы (1280): the same label stays on ONE line - the wrap is only for a phone", async () => {
  const server = (request) => request.method === "PUT" && request.path === "/auth/org/groups/g1/price" && isDry(request) ? { json: { dry_run: true, impact: priceImpact, issued: issued() } } : null;
  const run = await mount("money-v.entry.tsx", "groupPrice", server, { width: 1280 });
  await run.page.waitForSelector("#group-price-amount");
  await run.page.fill("#group-price-amount", "1 000 000");
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  const save = run.page.locator('button[form="group-price-form"]');
  const lines = await save.evaluate((el) => { const range = document.createRange(); range.selectNodeContents(el); return Math.round(range.getBoundingClientRect().height / (parseFloat(getComputedStyle(el).lineHeight) || 20)); });
  assert.equal(lines, 1, "one line on a wide screen");
  assert.ok(await save.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await shot(run.page, "E1-group-price", 1280);
  await run.page.close();
});

test("Э1 индивидуальная цена и «Вернуть цену группы» (375): the buttons are read whole", async () => {
  const server = (request) => request.method === "PUT" && request.path === "/auth/org/memberships/m1/price-override" && isDry(request) ? { json: { dry_run: true, impact: priceImpact, issued: issued() } } : null;
  const assign = await mount("money-v.entry.tsx", "assignOverride", server);
  await assign.page.waitForSelector("#membership-price-amount");
  await assign.page.fill("#membership-price-amount", "1 000 000");
  await assign.page.fill("#membership-price-reason", "скидка семье");
  await assign.page.waitForSelector('[data-testid="issued-debt"]');
  await check(assign, "индивидуальная цена", /подтвердить долг$/);
  await shot(assign.page, "E1-override", 375);
  await assign.page.close();
  const back = await mount("money-v.entry.tsx", "returnPrice", server);
  await back.page.waitForSelector('[data-testid="issued-debt"]');
  await check(back, "вернуть цену группы", /^Вернуть и подтвердить долг$/);
  await back.page.close();
});

test("Э1 пауза (375): create / end / cancel - «… и подтвердить долг» is read whole", async () => {
  const day = (shift) => new Date(Date.now() + shift * 86400000).toISOString().slice(0, 10);
  const dmy = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
  const row = (id, first, last) => ({ id, membership_id: "m-a", first_day: first, last_day: last, days: 4, reason: null, created_by_name: null, created_at: null, voided_at: null, void_reason: null });
  const saved = (pause, extra = {}) => ({ pause, impact: { charged_delta: -80000, paid_until_before: null, paid_until_after: null, debt_before: 0, debt_after: 0, advance_before: 0, advance_after: 0 }, lessons: { excluded: [], attended: [] }, payroll: null, dry_run: false, row: null, ...extra });
  const running = row("pr", day(-2), day(3));
  const server = F.baseServer((request) => {
    if (request.method === "GET" && request.path === "/auth/org/memberships/m-a/pauses") return { json: [running] };
    const dry = isDry(request);
    if (request.method === "POST" && request.path === "/auth/org/memberships/m-a/pauses") return dry ? { json: saved(row("pn", day(1), day(4)), { dry_run: true, issued: issued() }) } : null;
    if (request.method === "PATCH" && request.path === "/auth/org/pauses/pr") return dry ? { json: saved(running, { dry_run: true, issued: issued() }) } : null;
    if (request.method === "POST" && request.path === "/auth/org/pauses/pr/void") return dry ? { json: { pause: running, impact: null, row: null, issued: issued() } } : null;
    return null;
  });
  const open = async () => { const run = await mount("money2.entry.tsx", "pause", server, { props: { moneyAvailable: true } }); await run.page.waitForSelector('section[aria-label="Паузы ученика"]'); return run; };
  const end = await open();
  await end.page.locator('[data-testid="pause-end"]').click();
  await end.page.waitForSelector('[data-testid="issued-debt"]');
  await check(end, "пауза: закончить", /^Закончить паузу и подтвердить долг$/);
  await shot(end.page, "E1-pause-end", 375);
  await end.page.close();
  const cancel = await open();
  await cancel.page.locator('[data-testid="pause-void"]').first().click();
  await cancel.page.waitForSelector('[data-testid="issued-debt"]');
  await check(cancel, "пауза: снять", /^Снять паузу целиком и подтвердить долг$/);
  await shot(cancel.page, "E1-pause-void", 375);
  await cancel.page.close();
  const make = await open();
  await make.page.locator('[data-testid="pause-new"]').click();
  await make.page.fill("#pause-first", dmy(day(1)));
  await make.page.fill("#pause-last", dmy(day(4)));
  await make.page.waitForSelector('[data-testid="issued-debt"]');
  await check(make, "пауза: поставить", /^Поставить на паузу и подтвердить долг$/);
  await shot(make.page, "E1-pause-new", 375);
  await make.page.close();
});

test("Э1 остаток на начало, отмена оплаты, справка, пакет остатков (375): the buttons are read whole", async () => {
  const opening = await mount("money-v.entry.tsx", "opening", (request) => request.method === "PUT" && request.path === "/auth/org/memberships/m1/opening-balance" && isDry(request) ? { json: { opening: null, impact: { charged_delta: 0, paid_until_before: null, paid_until_after: null, debt_before: 0, debt_after: 0, advance_before: 0, advance_after: 0 }, dry_run: true, row: null, warnings: [], issued: issued() } } : null);
  await opening.page.waitForSelector("#opening-form");
  await opening.page.fill("#opening-paid-until", "20.12.2026");
  await opening.page.waitForSelector('[data-testid="issued-debt"]');
  await check(opening, "остаток на начало", /^Сохранить и подтвердить долг$/);
  await shot(opening.page, "E1-opening", 375);
  await opening.page.close();
  const voided = await mount("money.entry.tsx", "voidPayment", (request) => request.method === "POST" && request.path === "/auth/org/payments/p1/void" && isDry(request) ? { json: { payment: { id: "p1" }, row: { membership_id: "m1" }, money_effects: { students: [], payroll: [], text: "", dryRun: true }, issued: issued() } } : null);
  await voided.page.waitForSelector("#record-void-reason");
  await voided.page.fill("#record-void-reason", "оплата внесена по ошибке");
  await voided.page.waitForSelector('[data-testid="issued-debt"]');
  await check(voided, "отмена оплаты", /подтвердить долг$/);
  await voided.page.close();
  const target = { items: [{ id: "e1", status: "pending", studentName: "Иванов Иван", groupName: "7-А Алгебра", lessonDate: "2026-11-05", reason: "болел", createdBy: null }], decision: "confirmed", noteMode: "none" };
  const excuse = await mount("money.entry.tsx", "excuse", (request) => request.method === "POST" && /attendance\/excuses\/e1\/review$/.test(request.path) && isDry(request) ? { json: { id: "e1", status: "pending", money_effects: { students: [], payroll: [], text: "" }, issued: issued() } } : null, { props: { target } });
  await excuse.page.waitForSelector('[data-testid="issued-debt"]');
  await check(excuse, "справка", /^Подтвердить пропуск и долг$/);
  await shot(excuse.page, "E1-excuse", 375);
  await excuse.page.close();
  const rawOk = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "openings", "O04_preview_ok.json"), "utf8"));
  const batch = await mount("money-v.entry.tsx", "openingsReview", () => null, { props: { preview: { ...rawOk, issued: { ...issued({ total: 12000000 }), students: 2 } } } });
  await batch.page.waitForSelector('[data-testid="issued-debt"]');
  await check(batch, "остатки пакетом", /подтвердить долг$/);
  await shot(batch.page, "E1-openings-batch", 375);
  await batch.page.close();
});

test("Э1 «Простить N сум» (375): the sum of seven digits - the button of the window and the tile of the leave window are read whole", async () => {
  const row = { membership_id: "m1", student_id: "st1", student_name: "Иванов Иван", group_id: "g1", group_name: "7-А Алгебра", is_primary: true, is_active: true, status: "ok", debt: 1500000, advance: 1500000 };
  const writeoff = await mount("money-v.entry.tsx", "writeoff", () => null, { props: { row } });
  await writeoff.page.waitForSelector("#writeoff-form");
  await check(writeoff, "простить сумму", /^Простить 1 500 000 сум$/);
  await shot(writeoff.page, "E1-writeoff", 375);
  await writeoff.page.close();
  const refund = await mount("money-v.entry.tsx", "refund", () => null, { props: { row } });
  await refund.page.waitForSelector("form");
  await check(refund, "вернуть аванс", /сум$/);
  await refund.page.close();
  const money = `1${NB}200${NB}000${NB}сум`;
  const words = { debtLine: `Останется долг ${money}`, keepLabel: "Оставить долг", keepHint: "оплатить можно и после ухода", forgiveLabel: `Простить ${money}`, details: [] };
  const leave = await mount("money2.entry.tsx", "leave", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/groups/ga/students/st1/leave-preview" ? { json: { as_of: "2026-11-16", memberships: [{ ...F.leaveMembership(0), ...words }] } } : null)));
  await leave.page.waitForSelector('[data-testid="settle-tiles"]');
  const facts = await check(leave, "уход: простить", null);
  assert.ok(facts.some((f) => /Простить 1 200 000 сум/.test(f.label.replace(/ /g, " "))), "the tile «Простить 1 200 000 сум» was measured");
  await shot(leave.page, "E1-leave-forgive", 375);
  await leave.page.close();
});

test("Э1 начало учёта (375): the button of the section «Сохранить и подтвердить долг» is read whole", async () => {
  const BOUNDS = { min_date: "2026-11-01", max_date: null, min_reason: "Зарплата за октябрь уже сохранена — начало учёта нельзя перенести раньше 01.11", max_reason: null };
  const settings = { ...X.SETTINGS, accounting_start_date: "2026-11-05", accounting_start_bounds: BOUNDS };
  const server = (request) => {
    if (request.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
    if (request.path === "/auth/org/groups") return { json: [{ id: "g1", name: "Математика 7", teacher_id: "t1" }] };
    if (request.path === "/auth/org/settings/payments") {
      if (request.method === "GET") return { json: settings };
      if (isDry(request)) return { json: { ...settings, dry_run: true, accounting_start_date: request.body.accounting_start_date, impact: { memberships_with_new_debt: 1, debt_delta: 40000 }, issued: issued({ total: 4000000 }) } };
    }
    return null;
  };
  const run = await mount("paydue.entry.tsx", "settings", server, { props: { moneyAvailable: true } });
  await run.page.waitForSelector('[data-testid="accounting-start-change"]');
  await run.page.click('[data-testid="accounting-start-change"]');
  await run.page.fill("#payments-accounting-start", "10.11.2026");
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  await assertButtonsFit(run.page, "375 начало учёта", '[data-testid="accounting-start-editor"]');
  const save = run.page.getByRole("button", { name: /^Сохранить и подтвердить долг$/ });
  assert.equal(await save.count(), 1);
  assert.ok(await save.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "the label of the section button is whole");
  await shot(run.page, "E1-accounting-start", 375);
  await run.page.close();
});

test("Э1 отмена выходного (375): «Отменить выходной и подтвердить долг» is read whole", async () => {
  const { answer } = require("./helpers/lesson-rules-answers.cjs");
  const day1 = answer("day_off_applied").dayOff;
  const plan = { dayOff: day1, restored: [], kept: [], dryRun: true, summary: "Вернём в расписание: 1 урок", issued: issued() };
  const server = (request) => {
    if (request.method === "GET" && request.path === "/auth/org/days-off") return { json: [day1] };
    if (request.method === "POST" && /\/days-off\/[^/]+\/void$/.test(request.path) && isDry(request)) return { json: plan };
    return null;
  };
  const run = await mount("lesson-rules.entry.tsx", "days-off", server);
  await run.page.waitForSelector('[data-testid="days-off-panel"]');
  await run.page.getByRole("button", { name: /^Отменить выходной:/ }).click();
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  await check(run, "отмена выходного", /^Отменить выходной и подтвердить долг$/);
  await shot(run.page, "E1-day-off", 375);
  await run.page.close();
});

// ═══════════════════════════════════════ Э2: the toast of a partly saved weekly lesson does not cover «Сохранить урок»
const BLOCK_NONE = null;
const lessonAnswer = (body) => ({ json: { id: `l${body.dayOfWeek}`, groupId: "g1", groupName: "7-А", classLevel: 7, subject: "Математика", dayOfWeek: body.dayOfWeek, startTime: body.startTime, endTime: body.endTime, room: null, format: "offline", color: "blue" } });
const hostServer = (refuseDay) => (request) => {
  if (request.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(request.path)) return { json: { groupId: "g1" } };
  if (request.method === "GET" && request.path === "/auth/org/schedule") return { json: [] };
  if (request.method === "POST" && request.path === "/auth/org/schedule/lessons") return request.body.dayOfWeek === refuseDay ? conflict("TEACHER_BUSY", "x", { conflicts: [], total: 0 }) : lessonAnswer(request.body);
  return null;
};
async function fillHost(page, days) {
  await page.getByRole("button", { name: "Добавить в расписание" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Добавить в расписание" });
  await dialog.waitFor();
  const names = { 1: "Пн Понедельник", 2: "Вт Вторник", 3: "Ср Среда", 4: "Чт Четверг", 5: "Пт Пятница", 6: "Сб Суббота" };
  for (const dayNumber of days) await dialog.getByRole("button", { name: names[dayNumber], exact: true }).click();
  await dialog.getByLabel("Начало").fill("17:00");
  await dialog.getByLabel("Окончание").fill("18:30");
  return dialog;
}
const toastsOf = (page) => page.locator('[data-tone="success"]').count();

for (const width of [375, 1280]) {
  test(`Э2 (${width}): some weekdays saved, one refused - the window stays open with ITS plaque and NO toast of success (it repeated the plaque and covered «Сохранить урок» on a phone)`, async () => {
    const run = await mount("ledger-freeze.entry.tsx", "scheduleHost", hostServer(5), { width, today: "2026-11-09" });
    const dialog = await fillHost(run.page, [3, 5]);
    const save = dialog.getByRole("button", { name: "Сохранить урок" });
    await save.click();
    await run.page.waitForSelector('[data-testid="weekly-add-error"]');
    assert.match(plain(await run.page.textContent('[data-testid="weekly-add-error"]')), /Ср добавлен, Пт — преподаватель занят/);
    assert.equal(await dialog.isVisible(), true, "the window stays open");
    // LESSONS 220: the plaque is IN VIEW at once (inside the visible part of the body, above the buttons) - no scroll by the person
    await run.page.waitForTimeout(700);   // a smooth scroll of the body finishes
    const seen = await run.page.evaluate(() => {
      const box = document.querySelector('[data-testid="weekly-add-error"]').getBoundingClientRect();
      const body = document.querySelector('[role="dialog"] [data-modal-part="body"]').getBoundingClientRect();
      const footer = document.querySelector('[role="dialog"] [data-modal-part="footer"]');
      return { top: box.top, bottom: box.bottom, bodyTop: body.top, floor: Math.min(body.bottom, footer ? footer.getBoundingClientRect().top : body.bottom) };
    });
    assert.ok(seen.top >= seen.bodyTop - 0.5 && seen.bottom <= seen.floor + 0.5, `the plaque of the outcome is in the visible part of the window ${JSON.stringify(seen)}`);
    // the moment after the save, and a few seconds later (the toast used to live 4-5 s): none, and the button is not covered
    for (const wait of [0, 1500, 4500]) {
      if (wait) await run.page.waitForTimeout(wait);
      assert.equal(await toastsOf(run.page), 0, `no toast of success after ${wait} ms`);
      const covered = await save.evaluate((el) => { const box = el.getBoundingClientRect(); const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2); return !(top === el || el.contains(top)); });
      assert.equal(covered, false, `«Сохранить урок» is not covered after ${wait} ms`);
    }
    await shot(run.page, "E2-partial", width);
    // the refused day is fixed (dropped) and the rest is saved: the window closes and the toast says it, as before
    await dialog.getByRole("button", { name: "Пт Пятница", exact: true }).click();
    await save.click().catch(() => {});
    await run.page.waitForTimeout(300);
    await run.page.close();
  });

  test(`Э2 (${width}): every weekday saved - the window closes and the toast stands, as before`, async () => {
    const run = await mount("ledger-freeze.entry.tsx", "scheduleHost", hostServer(null), { width, today: "2026-11-09" });
    const dialog = await fillHost(run.page, [3, 5]);
    await dialog.getByRole("button", { name: "Сохранить урок" }).click();
    await run.page.waitForSelector('[data-tone="success"]');
    assert.match(plain(await run.page.locator('[data-tone="success"]').first().textContent()), /Уроки добавлены в расписание группы: Ср и Пт/);
    await run.page.getByRole("dialog", { name: "Добавить в расписание" }).waitFor({ state: "detached", timeout: 3000 });   // the window slides out
    await shot(run.page, "E2-full", width);
    await run.page.close();
  });
}

// ═══════════════════════════════════════ Э3: «k × price» of the row «Новые уроки» is not torn off
const SUB = "до 14.12 · ср 16.12, ср 23.12, ср 30.12 · 3 × 89 000";
for (const width of [1280, 375]) {
  test(`Э3 (${width}): the row «Новые уроки» of the statement - «3 × 89 000» stays on one line (a break only between the dates)`, async () => {
    const T = require("./helpers/transfer-proration-fixture.cjs");
    const statement = T.oldGroup();
    statement.rows[0] = T.chargeRow({ title: "Новые уроки", sub: SUB.replace("89 000", `89${NB}000`), debit: 267000 });
    const run = await openPage(browser, "money2.entry.tsx", (request) => (request.method === "GET" && request.path === "/auth/org/memberships/m-a/statement" ? { json: statement } : null), { width, height: width === 375 ? 812 : 900 });
    await run.page.evaluate((user) => window.mount("statement", user, { moneyAvailable: true }), OWNER);
    await run.page.waitForSelector('[data-testid="statement-summary"]');
    const all = run.page.getByRole("button", { name: "Все месяцы" });
    if (await all.count()) await all.click();
    await run.page.waitForSelector('[data-testid^="statement-row-"]');
    const quiet = run.page.locator("p", { hasText: "ср 16.12" }).first();
    await quiet.scrollIntoViewIfNeeded();
    const lines = await quiet.evaluate((el) => {
      const range = document.createRange(); const text = el.firstChild; const out = [];
      const full = text.textContent; let top = null; let current = "";
      for (let i = 0; i < full.length; i += 1) {
        range.setStart(text, i); range.setEnd(text, i + 1);
        const box = range.getClientRects()[0]; if (!box) continue;
        if (top === null || Math.abs(box.top - top) > 4) { if (current) out.push(current); current = ""; top = box.top; }
        current += full[i];
      }
      if (current) out.push(current);
      return out.map((line) => line.replace(/\s+/g, " ").trim());
    });
    assert.ok(lines.some((line) => /3 × 89 000$/.test(line.replace(/ /g, " "))), `«3 × 89 000» is not torn: ${JSON.stringify(lines)}`);
    assert.ok(!lines.some((line) => /^89 000$/.test(line.replace(/ /g, " ")) || /^×/.test(line)), `no line starts with the tail of the product: ${JSON.stringify(lines)}`);
    const facts = await run.page.evaluate((selector) => { const el = document.querySelector(selector); return { sideways: document.documentElement.scrollWidth - innerWidth, over: el ? el.scrollWidth - el.clientWidth : 0 }; }, "body");
    assert.ok(facts.sideways <= 0, `no sideways scroll: ${JSON.stringify(facts)}`);
    await shot(run.page, "E3-statement-new-lessons", width);
    await run.page.close();
  });
}

test("Э3 (pure): «число × число» is one piece - the spaces around × become non-breaking, a text without it is returned as it is", () => {
  const { tidyMoneyText } = require(path.join(root, "src/lib/money-format.ts"));
  assert.equal(tidyMoneyText("ср 16.12, ср 23.12 · 3 × 89 000"), `ср 16.12, ср 23.12 · 3${NB}×${NB}89${NB}000`);
  assert.equal(tidyMoneyText("2 × 100 000 сум"), `2${NB}×${NB}100${NB}000${NB}сум`);
  assert.equal(tidyMoneyText("Ноябрь × декабрь"), "Ноябрь × декабрь");
});

// ═══════════════════════════════════════ Э6: the row «Долг после исправления снят» prints «N → 0» in the column «Долг» (the fields of the server, as the direct row prints «0 → N»)
for (const width of [1280, 375]) {
  test(`Э6 (${width}): «Долг после исправления снят» - the column «Долг» «6 000 → 0 сум» from debt_before / debt_after, «Сумма» is empty; the direct row says «0 → 6 000 сум»`, async () => {
    const base = { id: "x", at: "2026-11-22T09:00:00", student_id: "st1", student_name: "Саидов Тимур", group_name: "5А", amount: 0, new_amount: null, receipt_no: null, reason: null, actor_name: "Рахимова Д.", debt_before: null, debt_after: null, consequence: null, from_group_name: null, to_group_name: null, first_day: null, last_day: null, new_receipt_no: null, paid_on: null, used_text: null, carried_pay_from: null, restored: null, sub: null };
    const page = F.decisionsPage();
    page.rows = [
      { ...base, id: "d1", kind: "debt_confirmed_after_correction", kind_label: "Долг после исправления", text: "Долг 6 000 сум после исправления: пауза 12.11–19.11 снята", line: "пауза 12.11–19.11 снята", debt_before: 0, debt_after: 6000 },
      { ...base, id: "d2", at: "2026-11-22T10:00:00", kind: "debt_confirmed_undone", kind_label: "Долг после исправления снят", text: "Долг 6 000 сум снят: исправление отменено", line: "пауза 12.11–19.11 снята", debt_before: 6000, debt_after: 0 },
      ...page.rows,
    ];
    page.total = page.rows.length;
    const run = await mount("money2.entry.tsx", "decisions", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/payments/decisions" ? { json: page } : null)), { width, props: { moneyAvailable: true } });
    await run.page.waitForSelector('[data-testid="decision-row"]');
    const rows = run.page.locator('[data-testid="decision-row"]');
    const direct = rows.nth(0); const undone = rows.nth(1);
    assert.match(plain(await undone.textContent()), /Долг после исправления снят/);
    assert.equal(plain(await direct.locator('[data-testid="decision-debt"]').textContent()).replace(/ /g, " "), "0 → 6 000 сум", "the direct row");
    assert.equal(plain(await undone.locator('[data-testid="decision-debt"]').textContent()).replace(/ /g, " "), "6 000 → 0 сум", "the undone row: the mirror of the direct one");
    assert.equal(plain(await undone.locator('[data-testid="decision-amount"]').textContent()).replace(/^Сумма/, ""), "", "«Сумма» is empty");
    assert.equal(plain(await undone.locator('[data-testid="decision-line"]').textContent()), "пауза 12.11–19.11 снята", "`line` as it came");
    await shot(run.page, "E6-debt-undone", width);
    await run.page.close();
  });
}

// ═══════════════════════════════════════ Э4: the plate «месяц закрыт» and its link are in view the moment the plate appears (a window that scrolls inside)
for (const height of [812, 600]) {
  test(`Э4 (375 x ${height}): «Открыть ведомость» is in the visible part of the window right after the refusal - the person scrolls nothing`, async () => {
    const MESSAGE = "Это изменение меняет зарплату за ноябрь 2027 (Альфов У.), а она уже сохранена 01.12.2027. Сначала переоткройте месяц — это делает владелец или администратор с доступом к деньгам.";
    const refusal = conflict("PERIOD_CLOSED", MESSAGE, { month: "2027-11", can_reopen: true, teacherId: "t1", teacherName: "Альфов У.", closedOn: "2027-12-01", sheetId: "sheet-1" });
    const run = await openPage(browser, "money-v.entry.tsx", (request) => request.method === "PUT" && request.path === "/auth/org/groups/g1/price" && isDry(request) ? refusal : null, { width: 375, height, today: null });
    await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["groupPrice", OWNER, {}]);
    await run.page.waitForSelector("#group-price-amount");
    await run.page.fill("#group-price-amount", "800 000");
    await run.page.waitForSelector('[data-testid="closed-month-open-sheet"]');
    await run.page.waitForTimeout(300);
    const view = await run.page.evaluate(() => {
      const link = document.querySelector('[data-testid="closed-month-open-sheet"]').getBoundingClientRect();
      const body = document.querySelector('[role="dialog"] [data-modal-part="body"]').getBoundingClientRect();
      const footer = document.querySelector('[role="dialog"] [data-modal-part="footer"]');
      const floor = Math.min(body.bottom, footer ? footer.getBoundingClientRect().top : body.bottom);
      return { linkTop: link.top, linkBottom: link.bottom, top: body.top, floor };
    });
    assert.ok(view.linkTop >= view.top && view.linkBottom <= view.floor + 0.5, `the link is in the visible part of the window: ${JSON.stringify(view)}`);
    await shot(run.page, `E4-closed-month-${height}`, 375);
    await run.page.close();
  });
}

test("Э1 опись: every window above was measured, and a label that does not fit one line wrapped", () => {
  const wanted = ["цена группы", "индивидуальная цена", "вернуть цену группы", "пауза: закончить", "пауза: снять", "пауза: поставить", "остаток на начало", "отмена оплаты", "справка", "остатки пакетом", "простить сумму", "вернуть аванс", "уход: простить", "отмена выходного"];
  for (const name of wanted) assert.ok(SEEN.some((item) => item.where === name), `measured: ${name}`);
  console.log("INVENTORY " + JSON.stringify(SEEN.map((item) => [item.where, item.label, item.lines, item.height])));
});
