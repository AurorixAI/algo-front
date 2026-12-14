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
const { deferred } = require("./helpers/dom-answers.cjs");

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
  SEEN.push({ where, label: main.label, lines: main.lines, height: main.height, lineWidths: main.lineWidths });
  // Э7: a label that wraps is split evenly - the last line is not a lone word («… и подтвердить / долг»): the second line is not shorter than 40 % of the first (the lines are measured by the letters)
  for (const f of facts.filter((x) => /(и|подтвердить) долг$/.test(x.label) && x.lines >= 2)) {
    assert.equal(f.lineWidths.length, f.lines, `${where}: «${f.label}» the lines by the letters (${JSON.stringify(f.lineWidths)}) and by the height (${f.lines}) agree`);
    assert.ok(f.lineWidths[f.lineWidths.length - 1] >= 0.4 * f.lineWidths[0], `${where}: «${f.label}» has no orphan - the last line ${f.lineWidths[f.lineWidths.length - 1]} px is under 40 % of the first ${f.lineWidths[0]} px`);
  }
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

test("Э1 пауза (375): create / end / cancel - «… и подтвердить долг» is read whole (ALGO-72 А12: «поставить» is a state the server does not give: protection for the future)", async () => {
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
  // ALGO-72 А12: a NEW pause with a debt to confirm (`issued`) is a state the server does NOT give today (only «закончить» and «снять» come with it): a sample of the protection for the future,
  // the branch of the screen stays; the picture E1-pause-new is no picture of a reachable state
  const make = await open();
  await make.page.locator('[data-testid="pause-new"]').click();
  await make.page.fill("#pause-first", dmy(day(1)));
  await make.page.fill("#pause-last", dmy(day(4)));
  await make.page.waitForSelector('[data-testid="issued-debt"]');
  await check(make, "пауза: поставить", /^Поставить на паузу и подтвердить долг$/);
  await shot(make.page, "E1-pause-new", 375);
  await make.page.close();
});

// Э8: the buttons of the window «Пауза ученика» are not lower than 44 px on a phone («Закончить паузу…», «Снять паузу целиком…», «Назад», the confirm button); from 768 they are what they were (40 px)
for (const width of [375, 768, 1280]) {
  test(`Э8 пауза (${width}): the action buttons of the window are ${width < 768 ? "at least 44 px" : "40 px, as before"} high`, async () => {
    const day = (shift) => new Date(Date.now() + shift * 86400000).toISOString().slice(0, 10);
    const running = { id: "pr", membership_id: "m-a", first_day: day(-2), last_day: day(3), days: 4, reason: null, created_by_name: null, created_at: null, voided_at: null, void_reason: null };
    const server = F.baseServer((request) => {
      if (request.method === "GET" && request.path === "/auth/org/memberships/m-a/pauses") return { json: [running] };
      if (request.method === "PATCH" && request.path === "/auth/org/pauses/pr" && isDry(request)) return { json: { pause: running, impact: { charged_delta: -80000, paid_until_before: null, paid_until_after: null, debt_before: 0, debt_after: 0, advance_before: 0, advance_after: 0 }, lessons: { excluded: [], attended: [] }, payroll: null, dry_run: true, row: null, issued: issued() } };
      return null;
    });
    const run = await mount("money2.entry.tsx", "pause", server, { width, props: { moneyAvailable: true } });
    await run.page.waitForSelector('section[aria-label="Паузы ученика"]');
    const high = (testId) => run.page.locator(`[data-testid="${testId}"]`).first().evaluate((el) => el.offsetHeight);   // the layout height: the window opens with a small scale, a rect of it would be 4 % lower
    const heights = { end: await high("pause-end"), void: await high("pause-void") };
    await run.page.locator('[data-testid="pause-end"]').click();
    await run.page.waitForSelector('[data-testid="pause-act-confirm"]');
    heights.confirm = await high("pause-act-confirm");
    heights.back = await high("pause-act-back");
    for (const [name, value] of Object.entries(heights)) {
      if (width < 768) assert.ok(value >= 44 - 0.5, `375: «${name}» is ${value} px - not lower than 44`);
      else assert.equal(value, 40, `${width}: «${name}» is ${value} px - as before (40 px of the design system, not raised to 44)`);
    }
    await shot(run.page, "E8-pause-act", width);
    await run.page.close();
  });
}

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
  // Э10: the probe of the forgiveness answers (the sum and nothing else), so the sample has no «Не найдено · Повторить»
  const probe = (request) => (request.method === "POST" && request.path === "/auth/org/memberships/m1/writeoffs" && isDry(request) ? { json: { dry_run: true, writeoff: null, debt_before: 1500000, debt_after: 0, row: null, money_effects: { students: [], payroll: [], text: "" } } } : null);
  const writeoff = await mount("money-v.entry.tsx", "writeoff", probe, { props: { row } });
  await writeoff.page.waitForSelector("#writeoff-form");
  await check(writeoff, "простить сумму", /^Простить 1 500 000 сум$/);
  assert.equal(await writeoff.page.locator('[data-testid="forgiveness-failed"]').count(), 0, "Э10: the probe was answered - no «Повторить» in the sample");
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

// ALGO-72 А12: the server does NOT give a debt to confirm on «Отменить выходной» today - a sample of the protection for the future (the branch of the screen stays); the picture E1-day-off is no picture of a reachable state
test("Э1 отмена выходного (375): «Отменить выходной и подтвердить долг» is read whole (ALGO-72 А12: the state is not given by the server: protection for the future)", async () => {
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
const WEEK_MONDAY = "2026-11-09";   // the week of the page (today 09.11.2026)
const isoOfDay = (dayOfWeek) => { const d = new Date(`${WEEK_MONDAY}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + dayOfWeek - 1); return d.toISOString().slice(0, 10); };
// Э10: the stub of the schedule keeps what was saved and gives it back (as the server does), so the grid behind the toast is not empty after the save
const hostServer = (refuseDay) => {
  const saved = [];
  return (request) => {
    if (request.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(request.path)) return { json: { groupId: "g1", lessons: saved.map((lesson) => ({ ...lesson.json.lesson, date: isoOfDay(lesson.json.lesson.dayOfWeek), instanceKey: `${isoOfDay(lesson.json.lesson.dayOfWeek)}_${lesson.json.lesson.id}`, status: "scheduled" })), statuses: {} } };
    if (request.method === "GET" && request.path === "/auth/org/schedule") return { json: saved.map((lesson) => lesson.json.lesson) };
    if (request.method === "POST" && request.path === "/auth/org/schedule/lessons") {
      if (request.body.dayOfWeek === refuseDay) return conflict("TEACHER_BUSY", "x", { conflicts: [], total: 0 });
      const answer = lessonAnswer(request.body);
      if (!request.body.dryRun) saved.push({ json: { lesson: answer.json } });
      return answer;
    }
    return null;
  };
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
    // Э10: the lessons that were saved stand in the grid at once (no reload): two cards, Ср 11.11 and Пт 13.11, behind the toast
    await run.page.waitForFunction(() => document.querySelectorAll('[data-testid="schedule-card"]').length === 2, null, { timeout: 5000 }).catch(async (error) => { throw new Error(`${error.message} calls: ${run.calls.map((call) => `${call.method} ${call.path}`).join(" | ")} cards: ${await run.page.locator('[data-testid="schedule-card"]').count()}`); });
    const dates = await run.page.locator('[data-testid="schedule-card"]').evaluateAll((cards) => cards.map((card) => (card.getAttribute("aria-label") || card.textContent || "").slice(0, 40)));
    assert.equal(dates.length, 2, `the two saved lessons are in the grid: ${JSON.stringify(dates)}`);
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
    const run = await openPage(browser, "money2.entry.tsx", (request) => (request.method === "GET" && request.path === "/auth/org/memberships/m-a/statement" ? { json: statement } : request.method === "GET" && request.path === "/auth/org/memberships/m-a/payments" ? { json: [] } : null), { width, height: width === 375 ? 812 : 900 });   // Э10: the list of the payments answers (none), so the sample has no «Не удалось загрузить отметки оплат»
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
  test(`Э6 + Э13 (${width}): «Долг после исправления снят» - the column «Долг» «6 000 → 0 сум» from debt_before / debt_after, «Сумма» is empty; the direct row says «0 → 6 000 сум»`, async () => {
    const base = { id: "x", at: "2026-11-22T09:00:00", student_id: "st1", student_name: "Саидов Тимур", group_name: "5А", amount: 0, new_amount: null, receipt_no: null, reason: null, actor_name: "Рахимова Д.", debt_before: null, debt_after: null, consequence: null, from_group_name: null, to_group_name: null, first_day: null, last_day: null, new_receipt_no: null, paid_on: null, used_text: null, carried_pay_from: null, restored: null, sub: null };
    // the rows stand as the server sends them (Э10): the newest on top, inside a day too (`at` falls); the three rows of this test are the latest of 22.11
    const page = F.decisionsPage();
    page.rows = [
      { ...base, id: "d1", at: "2026-11-22T13:00:00", kind: "debt_confirmed_after_correction", kind_label: "Долг после исправления", text: "Долг 6 000 сум после исправления: пауза 12.11–19.11 снята", line: "пауза 12.11–19.11 снята", debt_before: 0, debt_after: 6000 },
      { ...base, id: "d2", at: "2026-11-22T14:00:00", kind: "debt_confirmed_undone", kind_label: "Долг после исправления снят", text: "Долг 6 000 сум снят: исправление отменено", line: "пауза 12.11–19.11 снята", debt_before: 6000, debt_after: 0 },
      // Э13: a part of the debt was paid first (6 000 → 2 000 paid → 4 000 left); the row of the payment takes 2 000 off the confirmation: «6 000 → 4 000», the column «Сумма» is empty
      { ...base, id: "d3", at: "2026-11-22T15:00:00", kind: "debt_confirmed_undone", kind_label: "Долг после исправления снят", text: "Долг 2 000 сум снят: оплата внесена, 2 000 сум", line: "оплата внесена", debt_before: 6000, debt_after: 4000 },
      ...page.rows,
    ].sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0));
    page.total = page.rows.length;
    const run = await mount("money2.entry.tsx", "decisions", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/payments/decisions" ? { json: page } : null)), { width, props: { moneyAvailable: true } });
    await run.page.waitForSelector('[data-testid="decision-row"]');
    const rows = run.page.locator('[data-testid="decision-row"]');
    const part = rows.nth(0); const undone = rows.nth(1); const direct = rows.nth(2);
    const debtOf = async (row) => plain(await row.locator('[data-testid="decision-debt"]').textContent()).replace(/ /g, " ");
    assert.match(plain(await undone.textContent()), /Долг после исправления снят/);
    assert.equal(await debtOf(direct), "0 → 6 000 сум", "the direct row");
    assert.equal(await debtOf(undone), "6 000 → 0 сум", "the undone row: the mirror of the direct one");
    assert.equal(plain(await undone.locator('[data-testid="decision-amount"]').textContent()).replace(/^Сумма/, ""), "", "«Сумма» is empty");
    assert.equal(plain(await undone.locator('[data-testid="decision-line"]').textContent()), "пауза 12.11–19.11 снята", "`line` as it came");
    assert.match(plain(await part.textContent()), /Долг после исправления снят/);
    assert.equal(await debtOf(part), "6 000 → 4 000 сум", "Э13: a part of the confirmation was taken off - what stood before and what is left");
    assert.equal(plain(await part.locator('[data-testid="decision-amount"]').textContent()).replace(/^Сумма/, ""), "", "Э13: «Сумма» is empty");
    assert.equal(plain(await part.locator('[data-testid="decision-line"]').textContent()), "оплата внесена", "Э15: `line` as the real server sends it - no sum in the row itself");
    await shot(run.page, "E6-debt-undone", width);     // the rows as they stand (collapsed); the opening comes next
    await part.click();      // the sum of the payment is in the opened text (`text` of the server), as it is on the real server
    assert.match(plain(await run.page.locator('[data-testid="decision-details"] [data-testid="decision-text"]').first().textContent()).replace(/ /g, " "), /оплата внесена, 2 000 сум/, "Э15: the sum of the payment is in the opened text");
    await run.page.close();
  });
}

const CLOSED_TODAY = "2026-12-15";   // the day of the field «Действует с» and the month of the plate are of one year (Э10)
const CLOSED_MESSAGE = "Это изменение меняет зарплату за ноябрь 2026 (Альфов У.), а она уже сохранена 03.12.2026. Сначала переоткройте месяц — это делает владелец или администратор с доступом к деньгам.";
const closedRefusal = () => conflict("PERIOD_CLOSED", CLOSED_MESSAGE, { month: "2026-11", can_reopen: true, teacherId: "t1", teacherName: "Альфов У.", closedOn: "2026-12-03", sheetId: "sheet-1" });
// ═══════════════════════════════════════ Э4: the plate «месяц закрыт» and its link are in view the moment the plate appears (a window that scrolls inside)
for (const height of [812, 600]) {
  test(`Э4 (375 x ${height}): «Открыть ведомость» is in the visible part of the window after the refusal (the field has lost the focus) - the person scrolls nothing`, async () => {
    const refusal = closedRefusal();
    const run = await openPage(browser, "money-v.entry.tsx", (request) => request.method === "PUT" && request.path === "/auth/org/groups/g1/price" && isDry(request) ? refusal : null, { width: 375, height, today: CLOSED_TODAY });
    await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["groupPrice", OWNER, {}]);
    await run.page.waitForSelector("#group-price-amount");
    await run.page.fill("#group-price-amount", "800 000");
    await run.page.waitForSelector('[data-testid="closed-month-open-sheet"]');
    await run.page.locator("#group-price-amount").blur();   // Э12: while the field has the focus the window does not scroll; the person leaves the field - the link comes into view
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

// Э12: while the person types into the field the window does not jump to the plate (the plate goes after every key and comes back after the probe); one scroll when the field loses the focus; a focus that is not in a field - at once
const geometry = (page) => page.evaluate(() => {
  const body = document.querySelector('[role="dialog"] [data-modal-part="body"]');
  const box = body.getBoundingClientRect();
  const footer = document.querySelector('[role="dialog"] [data-modal-part="footer"]');
  const floor = Math.min(box.bottom, footer ? footer.getBoundingClientRect().top : box.bottom);
  const inside = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return r.top >= box.top - 0.5 && r.bottom <= floor + 0.5; };
  return { scrollTop: Math.round(body.scrollTop), link: inside(document.querySelector('[data-testid="closed-month-open-sheet"]')), field: inside(document.querySelector("#group-price-amount")), plate: Boolean(document.querySelector('[data-testid="closed-month-notice"]')) };
});
async function openClosedPrice(answerOf = null, { height = 600, touch = false } = {}) {
  const where = touch ? { newPage: (options) => browser.newPage({ ...options, hasTouch: true, isMobile: true }) } : browser;
  const run = await openPage(where, "money-v.entry.tsx", answerOf ?? ((request) => request.method === "PUT" && request.path === "/auth/org/groups/g1/price" && isDry(request) ? closedRefusal() : null), { width: 375, height, today: CLOSED_TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["groupPrice", OWNER, {}]);
  await run.page.waitForSelector("#group-price-amount");
  return run;
}

test("Э12 (375 x 600): typing in the field - the plate comes, the window does not scroll and the field stays in view; the field loses the focus - ONE scroll, the link is in view", async () => {
  const run = await openClosedPrice();
  await run.page.locator("#group-price-amount").fill("");      // the field holds the present price: clear it, then type with the keys (the focus stays in the field)
  await run.page.keyboard.type("800000");
  await run.page.waitForSelector('[data-testid="closed-month-open-sheet"]');
  await run.page.waitForTimeout(700);
  const typing = await geometry(run.page);
  assert.equal(typing.plate, true, "the plate is there");
  assert.equal(typing.scrollTop, 0, `(а) the window did not scroll while the field has the focus ${JSON.stringify(typing)}`);
  assert.equal(typing.field, true, `(а) the field is in the visible part ${JSON.stringify(typing)}`);
  assert.equal(typing.link, false, `(а) the scenario is real: at 600 px the link is under the fold while the person types ${JSON.stringify(typing)}`);
  // the person goes on typing: the plate goes with the first key and comes back after the probe - still no jump
  await run.page.keyboard.type("0");
  await run.page.waitForSelector('[data-testid="closed-month-notice"]', { state: "detached", timeout: 3000 });   // the window takes the plate off while the request changes
  await run.page.waitForSelector('[data-testid="closed-month-open-sheet"]');
  await run.page.waitForTimeout(700);
  const again = await geometry(run.page);
  assert.equal(again.scrollTop, 0, `(а) the second appearance of the plate does not scroll either ${JSON.stringify(again)}`);
  assert.equal(again.field, true, "(а) the field is still in view");
  await shot(run.page, "E12-typing", 375);
  // (б) the field loses the focus - the plate is still there: ONE scroll, the link is in view at once
  await run.page.locator("#group-price-amount").blur();
  await run.page.waitForTimeout(400);
  const left = await geometry(run.page);
  assert.equal(left.link, true, `(б) the field lost the focus - the link is in the visible part ${JSON.stringify(left)}`);
  await shot(run.page, "E12-blurred", 375);
  await run.page.close();
});

test("Э12 (375 x 600): the focus is on a button, not in a field, when the plate appears - the link is in view at once (as before)", async () => {
  const hold = deferred();
  const run = await openClosedPrice(async (request) => {
    if (request.method === "PUT" && request.path === "/auth/org/groups/g1/price" && isDry(request)) { await hold.promise; return closedRefusal(); }
    return null;
  });
  await run.page.fill("#group-price-amount", "800 000");
  await run.page.locator('[data-testid="confirm-cancel"]').focus();     // the person pressed a button before the answer came
  hold.open();
  await run.page.waitForSelector('[data-testid="closed-month-open-sheet"]');
  await run.page.waitForTimeout(400);
  const seen = await geometry(run.page);
  assert.equal(seen.link, true, `(в) the focus is not in a field - the link is in view at once ${JSON.stringify(seen)}`);
  await run.page.close();
});

// Э14: ONE press on any element of the window works from the first time while the focus is in a text field and the plate is there: the field loses the focus at the mousedown of the press, and a scroll
// of the window right then (Э12) moved the target from under the finger.  The press is a touch (`touchscreen.tap`) and a mouse press held 120 ms; the plate comes into view after the press, not during it.
const TOUCH_BOX = async (page, selector) => { const box = await page.locator(selector).first().boundingBox(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; };
const CALENDAR_ICON = '[role="dialog"] button[aria-label="Открыть календарь"]';
async function typeIntoPrice(run) {
  await run.page.fill("#group-price-amount", "800 000");        // the focus stays in the field
  await run.page.waitForSelector('[data-testid="closed-month-open-sheet"]');
  await run.page.waitForTimeout(500);
  const state = await geometry(run.page);
  assert.equal(state.scrollTop, 0, `the window did not scroll while the person types ${JSON.stringify(state)}`);
  assert.equal(await run.page.evaluate(() => document.activeElement && document.activeElement.id), "group-price-amount", "the focus is in the price field");
}
const tap = async (run, selector) => { const at = await TOUCH_BOX(run.page, selector); await run.page.touchscreen.tap(at.x, at.y); };
/** The gap between the field «Действует с» and its calendar (the calendar sits below or above the field). */
const calendarGap = (page) => page.evaluate(() => {
  const field = document.querySelector("#group-price-from").getBoundingClientRect();
  const calendar = document.querySelector('[data-testid="date-calendar"]');
  if (!calendar) return null;
  const c = calendar.getBoundingClientRect();
  return Math.round(Math.min(Math.abs(c.top - field.bottom), Math.abs(field.top - c.bottom)) * 10) / 10;
});
/** The window and the calendar at rest: nothing animates and the rectangles of the window, the field and the calendar are the same in two readings 100 ms apart (within 2 s). */
async function calm(page) {
  const read = () => page.evaluate(() => JSON.stringify({ running: document.getAnimations().filter((a) => a.playState === "running").length, boxes: ['[role="dialog"]', "#group-price-from", '[data-testid="date-calendar"]'].map((q) => { const e = document.querySelector(q); return e ? e.getBoundingClientRect().toJSON() : null; }) }));
  let last = await read();
  for (const start = Date.now(); Date.now() - start < 2000;) {
    await page.waitForTimeout(100);
    const now = await read();
    if (now === last && JSON.parse(now).running === 0) return;
    last = now;
  }
  throw new Error(`the window did not come to rest: ${last}`);
}
/** The gap field-calendar at rest (the window opens with a scale animation: a measure in the middle of it is wrong). */
async function settledGap(page) { await calm(page); return calendarGap(page); }
/** Milliseconds from now until the link of the plate is in the visible part of the window (null after `limit`). */
const linkInViewWithin = (page, limit) => page.evaluate(async (max) => {
  const t0 = performance.now();
  const inView = () => {
    const link = document.querySelector('[data-testid="closed-month-open-sheet"]');
    const body = document.querySelector('[role="dialog"] [data-modal-part="body"]');
    if (!link || !body) return false;
    const l = link.getBoundingClientRect(); const b = body.getBoundingClientRect();
    const footer = document.querySelector('[role="dialog"] [data-modal-part="footer"]');
    const floor = Math.min(b.bottom, footer ? footer.getBoundingClientRect().top : b.bottom);
    return l.top >= b.top - 0.5 && l.bottom <= floor + 0.5;
  };
  while (performance.now() - t0 <= max) { if (inView()) return Math.round(performance.now() - t0); await new Promise((r) => setTimeout(r, 20)); }
  return null;
}, limit);

for (const height of [600, 812]) {
  test(`Э14 п.2 (375 x ${height}): a TOUCH on the calendar icon opens the calendar from the first time - the window did not move under the finger`, async () => {
    const run = await openClosedPrice(null, { height, touch: true });
    await typeIntoPrice(run);
    await tap(run, CALENDAR_ICON);
    await run.page.waitForSelector('[data-testid="date-calendar"]', { timeout: 1500 });   // ONE touch: the calendar is open
    await run.page.waitForTimeout(500);
    const after = await geometry(run.page);
    assert.equal(after.scrollTop, 0, `п.4: the window does not scroll under the open calendar ${JSON.stringify(after)}`);
    assert.equal(await run.page.locator('[data-testid="date-calendar"]').count(), 1, "the calendar stays open");
    await shot(run.page, "E14-picker-one-tap", 375);
    await run.page.close();
  });

  test(`Э14 п.2 (375 x ${height}): a MOUSE press held 120 ms on the calendar icon - no scroll between the press and the release, the calendar opens`, async () => {
    const run = await openClosedPrice(null, { height });
    await typeIntoPrice(run);
    const at = await TOUCH_BOX(run.page, CALENDAR_ICON);
    await run.page.mouse.move(at.x, at.y);
    await run.page.mouse.down();
    await run.page.waitForTimeout(120);
    const held = await run.page.evaluate(() => Math.round(document.querySelector('[role="dialog"] [data-modal-part="body"]').scrollTop));
    assert.equal(held, 0, "no scroll between the press and the release");
    await run.page.mouse.up();
    await run.page.waitForSelector('[data-testid="date-calendar"]', { timeout: 1500 });
    await run.page.close();
  });

  test(`Э14 п.2,3 (375 x ${height}): a TOUCH on «Примечание» gives it the focus from the first time; the link of the plate comes into view within 500 ms`, async () => {
    const run = await openClosedPrice(null, { height, touch: true });
    await typeIntoPrice(run);
    await tap(run, "#group-price-note");
    const within = await linkInViewWithin(run.page, 500);
    assert.notEqual(within, null, "п.3: the link is in the visible part within 500 ms after the press");
    assert.equal(await run.page.evaluate(() => document.activeElement && document.activeElement.id), "group-price-note", "the first touch gave the note field the focus");
    await run.page.close();
  });

  test(`Э14 п.2 (375 x ${height}): a TOUCH on «Отмена» closes the window from the first time`, async () => {
    const run = await openClosedPrice(null, { height, touch: true });
    await typeIntoPrice(run);
    await tap(run, '[role="dialog"] [data-testid="confirm-cancel"]');
    await run.page.waitForFunction(() => window.__log.includes("close"), null, { timeout: 1500 });      // ONE touch: the window asked to close (the stand logs it)
    assert.equal(await run.page.evaluate(() => window.__log.filter((x) => x === "close").length), 1, "closed once");
    await run.page.close();
  });

  test(`Э14 п.2 (375 x ${height}): a TOUCH on the cross «Закрыть» closes the window from the first time`, async () => {
    const run = await openClosedPrice(null, { height, touch: true });
    await typeIntoPrice(run);
    await tap(run, '[role="dialog"] button[aria-label="Закрыть"]');
    await run.page.waitForFunction(() => window.__log.includes("close"), null, { timeout: 1500 });      // ONE touch: the window asked to close (the stand logs it)
    assert.equal(await run.page.evaluate(() => window.__log.filter((x) => x === "close").length), 1, "closed once");
    await run.page.close();
  });

  test(`Э14 п.4 (375 x ${height}): the calendar sits at its field as without the plate (±2 px); after a date is chosen, and after it is closed with no choice, the link is in view within 500 ms`, async () => {
    const run = await openClosedPrice(null, { height, touch: true });
    // the calendar with no plate at all: the gap to the field
    await calm(run.page);
    await tap(run, CALENDAR_ICON);
    await run.page.waitForSelector('[data-testid="date-calendar"]');
    const bare = await settledGap(run.page);
    await run.page.keyboard.press("Escape");
    await run.page.waitForSelector('[data-testid="date-calendar"]', { state: "detached" });
    await typeIntoPrice(run);
    await tap(run, CALENDAR_ICON);
    await run.page.waitForSelector('[data-testid="date-calendar"]', { timeout: 1500 });
    await run.page.waitForTimeout(500);       // longer than the pause before the scroll: a wrong scroll would have happened by now
    const withPlate = await settledGap(run.page);
    assert.equal((await geometry(run.page)).scrollTop, 0, "the window did not scroll under the open calendar");
    assert.ok(Math.abs(withPlate - bare) <= 2, `the gap field-calendar with the plate ${withPlate} px and without ${bare} px`);
    // a date is chosen: the calendar closes, the plate (asked again for the new date) is in view within 500 ms of the moment both are there
    await tap(run, '[data-testid="date-calendar"] button:not([disabled]):not([aria-label])');
    await run.page.waitForSelector('[data-testid="date-calendar"]', { state: "detached", timeout: 1500 });
    await run.page.waitForSelector('[data-testid="closed-month-open-sheet"]');
    const chosen = await linkInViewWithin(run.page, 500);
    assert.notEqual(chosen, null, "after a date was chosen the link is in view within 500 ms");
    await shot(run.page, "E14-after-picker", 375);
    // the calendar is opened once more and closed with no choice (Escape): the link stays / comes into view within 500 ms
    await run.page.fill("#group-price-amount", "700 000");
    await run.page.waitForSelector('[data-testid="closed-month-open-sheet"]');
    await tap(run, CALENDAR_ICON);
    await run.page.waitForSelector('[data-testid="date-calendar"]', { timeout: 1500 });
    await run.page.keyboard.press("Escape");
    await run.page.waitForSelector('[data-testid="date-calendar"]', { state: "detached" });
    assert.notEqual(await linkInViewWithin(run.page, 500), null, "after the calendar was closed with no choice the link is in view within 500 ms");
    await run.page.close();
  });

  test(`Э14 п.5 (375 x ${height}): leaving the field with Tab - the link of the plate is in view within 500 ms`, async () => {
    const run = await openClosedPrice(null, { height });
    await typeIntoPrice(run);
    await run.page.keyboard.press("Tab");
    assert.notEqual(await linkInViewWithin(run.page, 500), null, "п.5: within 500 ms after Tab");
    await run.page.close();
  });
}

test("Э1 опись: every window above was measured, and a label that does not fit one line wrapped", () => {
  const wanted = ["цена группы", "индивидуальная цена", "вернуть цену группы", "пауза: закончить", "пауза: снять", "пауза: поставить", "остаток на начало", "отмена оплаты", "справка", "остатки пакетом", "простить сумму", "вернуть аванс", "уход: простить", "отмена выходного"];
  for (const name of wanted) assert.ok(SEEN.some((item) => item.where === name), `measured: ${name}`);
  const wrapped = SEEN.filter((item) => item.lines >= 2 && /подтвердить долг$/.test(item.label));
  assert.ok(wrapped.length >= 3, `Э7: at least three of the measured buttons really wrap (group price, individual price, pause, day off) - ${wrapped.length}`);
  for (const item of wrapped) assert.ok(item.lineWidths[item.lineWidths.length - 1] >= 0.4 * item.lineWidths[0], `Э7: ${item.where}: no orphan ${JSON.stringify(item.lineWidths)}`);
  console.log("INVENTORY " + JSON.stringify(SEEN.map((item) => [item.where, item.label, item.lines, item.height])));
});
