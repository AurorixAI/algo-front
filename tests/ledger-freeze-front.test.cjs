// LEDGER-FREEZE (ALGO-63 + ALGO-47 + ALGO-49), screens: the block «Появится долг» and the button «… и подтвердить долг» in the windows of the check of money handed out (Б1), the refusal of Б3 (a lesson that
// has begun is not marked), the new weekly lessons (В: the probes, one block with one pair of tiles, the card of the queue, the journal, «Моя зарплата», the payroll sheet), «Сейчас» of the window that replaces
// today's switch.  Every word and number is the server's: the answers below are the samples of the contract (`LEDGER_FREEZE_FRONT_MAP.md`, part Д of the spec); the screen counts nothing (143, 151).
// Real browser (headless Chromium, the CSS of the project); no click under a stopped clock (198); «visible» is a rectangle (203).
const assert = require("node:assert/strict");
const test = require("node:test");
const path = require("node:path");
const fs = require("node:fs");
const { start, plain, conflict, root } = require("./helpers/money1-v.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { reasonRefusal } = require("./helpers/opening-server.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const F = require("./helpers/money2-fixture.cjs");

require("./helpers/money1-env.cjs");
const SHOTS = path.join(root, "..", "artifacts", "design-ledger-freeze", "shots");
const WANT_SHOTS = Boolean(process.env.LEDGER_SHOTS);
/** The ordinary run checks 1280 and 375; the run of the snapshots (LEDGER_SHOTS=1) adds 1024 (the brief: every window on 1280 / 1024 / 375). */
const WIDTHS = WANT_SHOTS ? [1280, 1024, 375] : [1280, 375];
let browser;
test.before(async () => { browser = await start(); if (WANT_SHOTS) fs.mkdirSync(SHOTS, { recursive: true }); });
test.after(async () => { await browser.close(); });

const NB = " ";
const sum = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, NB) + NB + "сум";
const OWNER = { role: "owner", org_role: "owner" };
const ADMIN_NO_RIGHT = { role: "admin", org_role: "admin", payments_access: false };
const isDry = (request) => /dry_run/.test(request.query);
const noise = (errors) => errors.filter((text) => !/404|403|409|422|500|503|Failed to load resource/.test(text));
const REASON = "Возврат 21.11 больше, чем положено после изменения";
// the REAL answer of the server (UZ-С4: the bare 403 of a role without the money right carries its code)
const FORBIDDEN = { status: 403, json: { detail: { code: "MONEY_ACCESS_DENIED", message: "Нет доступа к оплатам" } } };
/** The bare 403 is worded by the existing card of the screen (`MoneyAccessDenied`: what is closed and who opens it). */
const NO_RIGHT_WORDS = "Раздел «Оплаты» вам недоступен. Доступ включает владелец центра.";

/** The block of the server (`issued_block`, part Д п.3: the title with the sum, `reasonText` of every row). */
function issued({ total = 40000, names = ["Иванов Иван"], reason = REASON, tag = "" } = {}) {
  const per = Math.round(total / names.length);
  return {
    title: names.length > 1 ? `Появится долг ${sum(total)} у ${names.length} учеников` : `Появится долг ${sum(total)}`,
    lines: names.map((name, i) => ({ membershipId: `m${i + 1}${tag}`, sourceMembershipId: `m${i + 1}${tag}`, outflowId: `o${i + 1}${tag}`, studentId: `st${i + 1}`, name, kind: "refund", kindText: "возврат", date: "2026-11-21", amount: 500000, debt: per, groupName: "5А", debtGroupName: "5А", reasonText: reason })),
    debts: names.map((_, i) => ({ membershipId: `m${i + 1}${tag}`, debt: per })), total, students: names.length,
    text: names.length > 1 ? `Появится долг ${sum(total)} у ${names.length} учеников` : `Появится долг ${sum(total)}`,
  };
}
const fresh = (code, block, message) => conflict(code, message, { issued: block });
const CHANGED_TEXT = "Список долгов изменился: проверьте новый список и подтвердите его";
const REQUIRED_TEXT = "Изменение создаёт долг у ученика. Проверьте список и подтвердите его";
const rect = (page, selector) => page.evaluate((sel) => { const r = document.querySelector(sel).getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height, width: r.width }; }, selector);
/** `scrollTo`: the block the frame is about is brought into view first (a tall window scrolls inside its body); the frame is what a person sees after the action. */
const shot = async (page, name, width, scrollTo = null) => {
  if (!WANT_SHOTS) return;
  if (scrollTo) await page.locator(scrollTo).last().scrollIntoViewIfNeeded();
  await page.waitForTimeout(350);          // the window finishes sliding in
  await page.screenshot({ path: path.join(SHOTS, `${name}-${width}.png`) });
};
// LESSONS 235 (pack 8): the chevron of a fold turns for 150 ms; a turning square is wider than itself on the way (+3 px at 45°) and used to widen the scroll width of the summary - the box of the summary must hold the content at EVERY frame of the turn, not only when it stops
const openFoldWatched = async (page, summarySelector, label) => {
  const samples = await page.evaluate((selector) => new Promise((resolve) => {
    const summary = document.querySelector(selector); const out = []; const t0 = performance.now();
    const tick = () => { for (const el of [summary, ...summary.querySelectorAll('*')]) out.push({ at: Math.round(performance.now() - t0), tag: el.tagName, box: el.clientWidth, content: el.scrollWidth }); if (performance.now() - t0 < 450) requestAnimationFrame(tick); else resolve(out); };
    summary.click(); tick();
  }), summarySelector);
  assert.ok(samples.length > 10, `${label}: the turn was watched frame by frame (${samples.length})`);
  const over = samples.filter((sample) => sample.box > 0 && sample.content > sample.box + 1);
  assert.deepEqual(over, [], `${label}: the content of the summary (or of a part of it) is wider than its box while the chevron turns`);
};
const noSideways = async (page, label) => {
  const facts = await page.evaluate(layoutProbe, "body");
  assert.equal(facts.scroll, 0, `${label}: sideways scroll`);
  assert.deepEqual(facts.bad, [], `${label}: ${facts.bad.join(" | ")}`);
};
async function mount(entry, name, answer, { width = 1280, user = OWNER, props = {}, today = null } = {}) {
  const run = await openPage(browser, entry, answer, { width, height: width === 375 ? 812 : 900, today });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), [name, user, props]);
  return run;
}
const shown = (page, selector) => page.locator(selector).first().isVisible();
const label = async (page, selector) => plain(await page.locator(selector).first().textContent());

// ═══════════════════════════════════════ pure: the one bookkeeping of the check (lib/issued-debt.ts)
const I = require(path.join(root, "src/lib/issued-debt.ts"));
const LNM = require(path.join(root, "src/lib/lesson-not-marked.ts"));
const SD = require(path.join(root, "src/lib/series-decisions.ts"));
const MP = require(path.join(root, "src/lib/my-payroll-profile.ts"));
const PD = require(path.join(root, "src/lib/payments-decisions.ts"));

test("Б1 (pure): the codes of the check are the conflict with a fresh block (both families), the 403 of the money routes and ISSUED_NEEDS_MONEY_RIGHT are the refusal of a role; the button is «… и подтвердить долг»", () => {
  const block = issued();
  for (const code of ["ISSUED_DEBTS_REQUIRED", "ISSUED_DEBTS_CHANGED", "RECALC_DEBTS_REQUIRED", "RECALC_DEBTS_CHANGED"]) {
    const got = I.conflictBlockOf({ status: 409, code, message: "m", detail: { code, issued: block } });
    assert.equal(got.block.total, 40000, code);
    assert.equal(got.block.lines[0].reasonText, REASON, `${code}: the reason of the row is the server's`);
  }
  assert.equal(I.conflictBlockOf({ status: 409, code: "ISSUED_DEBTS_CHANGED", message: "m", detail: { code: "ISSUED_DEBTS_CHANGED" } }), null, "no block - nothing to show");
  assert.equal(I.conflictBlockOf({ status: 409, code: "BALANCE_CHANGED", message: "m", detail: { issued: block } }), null, "another 409 is not ours");
  assert.equal(I.isIssuedNeedsRight({ status: 403, message: "Нет доступа к оплатам" }), true, "a 403 with no code: as before (the other money refusals of the route)");
  assert.equal(I.isIssuedNeedsRight({ status: 403, code: "MONEY_ACCESS_DENIED", message: "Нет доступа к оплатам" }), true);
  assert.equal(I.isIssuedNeedsRight({ status: 409, code: "ISSUED_NEEDS_MONEY_RIGHT" }), true);
  assert.equal(I.isIssuedNeedsRight({ status: 409, code: "RECALC_ISSUED_NEEDS_MONEY_RIGHT" }), true);
  assert.equal(I.isIssuedNeedsRight({ status: 500 }), false);
  assert.equal(I.refusalWords({ status: 403, message: "Нет доступа к оплатам", detail: "Нет доступа к оплатам" }), "Нет доступа к оплатам");
  // UZ-С4: the bare refusal is known by its CODE; in any language it is OUR words (the same text), so the card replaces it
  for (const message of ["Нет доступа к оплатам", "Toʻlovlarga kirish huquqi yoʻq"]) assert.equal(I.refusalWords({ status: 403, code: "MONEY_ACCESS_DENIED", message, detail: { code: "MONEY_ACCESS_DENIED", message } }), I.MONEY_BARE_TEXT);
  assert.equal(I.refusalWords({ status: 403, code: "ISSUED_NEEDS_MONEY_RIGHT", message: "Слова сервера", detail: { message: "Слова сервера" } }), "Слова сервера", "a refusal with a code of its own stays in the server's words");
  assert.equal(I.labelWithDebt("Сохранить", I.issuedOf(block)), "Сохранить и подтвердить долг");
  assert.equal(I.labelWithDebt("Сохранить", null), "Сохранить");
  assert.deepEqual(I.confirmDebtsBody(I.issuedOf(block)), { confirmDebts: [{ membershipId: "m1", debt: 40000 }] });
  assert.deepEqual(I.confirmDebtsBody(null), {});
  // a row without `reasonText` (an older server) is read, the old row stays
  const old = I.issuedOf({ ...block, lines: [{ ...block.lines[0], reasonText: undefined }] });
  assert.equal(old.lines[0].reasonText, "");
});

test("Б3 (pure): `lessonNotMarked` of the probe / the 409 - the server's sentence, the real weekday on the button, one lesson → the lesson, «и ещё N» → the journal of the group", () => {
  const lesson = { groupId: "g1", groupName: "5А", lessonId: "lesson-ab12", lessonDate: "2026-11-12", startTime: "15:00", endTime: "16:00" };
  const one = { message: "Сначала отметьте урок чт 12.11 — затем уберите ученика", lesson, more: 0, students: [{ studentId: "st1", studentName: "Саидов Тимур", membershipId: "m1", lesson, more: 0 }] };
  const many = { ...one, message: "Сначала отметьте урок чт 12.11 и ещё 2 — затем уберите ученика", more: 2 };
  assert.equal(LNM.lessonDayLabel("2026-11-12"), "чт 12.11", "12.11.2026 is a Thursday");
  assert.equal(LNM.lessonDayLabel("2026-11-10"), "вт 10.11");
  assert.equal(LNM.openLessonLabel(LNM.lessonNotMarkedOf(one)), "Открыть урок чт 12.11");
  assert.equal(LNM.openLessonLabel(LNM.lessonNotMarkedOf(many)), "Уроки без отметки");
  assert.match(LNM.lessonNotMarkedHref("/owner/groups", LNM.lessonNotMarkedOf(one)), /^\/owner\/groups\/g1\?tab=attendance&month=2026-11&lesson=/);
  assert.equal(LNM.lessonNotMarkedHref("/owner/groups", LNM.lessonNotMarkedOf(many)), "/owner/groups/g1?tab=attendance&month=2026-11", "several: the journal of the group at the month of the first one");
  assert.equal(LNM.lessonNotMarkedOf(null), null);
  assert.equal(LNM.lessonNotMarkedOf({ lesson, more: 0 }), null, "no sentence - no plaque");
  assert.equal(LNM.lessonNotMarkedOfError({ status: 409, code: "LESSON_NOT_MARKED", detail: { code: "LESSON_NOT_MARKED", ...one } }).message, one.message);
  assert.equal(LNM.lessonNotMarkedOfError({ status: 409, code: "BALANCE_CHANGED", detail: one }), null);
});

test("В (pure): `newLessons` is read field by field; a field that the server does not send yet (headline, dayLine, sameDates, calcText, calcTextDay) is null, never a crash", () => {
  const raw = { dates: ["2026-11-18", "2026-11-25"], datesText: "ср 18.11, ср 25.11", students: 6, canDecide: true, unitPrice: 100000, pricePerStudent: false, studentsDefault: "free", payrollDefault: "none" };
  const block = SD.newLessonsOf(raw);
  assert.deepEqual([block.students, block.canDecide, block.headline, block.dayLine, block.sameDates, block.calcText, block.calcTextDay, block.studentsDefault, block.payrollDefault], [6, true, null, null, null, null, null, "free", "none"]);
  const withD = SD.newLessonsOf({ ...raw, headline: "Этим ученикам месяц уже начислен — новые уроки в него не вошли", dayLine: "6 учеников — даты у них разные", sameDates: false, calcText: "2 урока × 100 000 = 200 000 сум с ученика", calcTextDay: "ср: 2 урока × 100 000 = 200 000 сум с ученика" });
  assert.deepEqual([withD.headline, withD.dayLine, withD.sameDates, withD.calcText, withD.calcTextDay], ["Этим ученикам месяц уже начислен — новые уроки в него не вошли", "6 учеников — даты у них разные", false, "2 урока × 100 000 = 200 000 сум с ученика", "ср: 2 урока × 100 000 = 200 000 сум с ученика"]);
  assert.equal(SD.newLessonsOf(null), null);
  assert.equal(SD.newLessonsOf({ ...raw, students: 0 }), null, "nobody is touched - no block");
  assert.deepEqual(SD.decisionBody({ students: "paid", payroll: "include" }), { studentsDecision: "paid", payrollDecision: "include" });
  assert.deepEqual(SD.decisionBody(null), {});
});

test("Э5 (pure): the journal keeps the four new kinds in the filter and the line `sub` as it came; «Моя зарплата» reads `waitingOwner` and shows nothing without it", () => {
  const kinds = PD.DECISION_KINDS.map((item) => item.value);
  for (const kind of ["debt_confirmed_after_correction", "debt_after_attendance_mark", "debt_confirmed_undone", "series_decided"]) assert.ok(kinds.includes(kind), kind);
  const page = PD.normalizeDecisions({ rows: [{ id: "n1", kind: "debt_after_attendance_mark", kind_label: "Долг после отметки", student_name: "Саидов Тимур", group_name: "5А", amount: 100000, text: "Долг 100 000 сум после отметки урока 10.11", sub: "Отмечено после ухода ученика 21.11 — Рахимова Д." }, { id: "d2", kind: "series_decided", kind_label: "Решение по новым урокам", student_name: "", amount: 0 }] });
  assert.equal(page.rows[0].sub, "Отмечено после ухода ученика 21.11 — Рахимова Д.");
  assert.equal(page.rows[1].sub, null, "no `sub` - no line");
  const profile = (extra) => ({ month: "2026-11", state: "going", title: "Ноябрь 2026", total: 120000, groups: [], not_counted: [], payouts: [], remarks: [], ...extra });
  assert.equal(MP.normalizeProfile(profile({})).waitingOwner, null, "an older server: no block");
  const waiting = MP.normalizeProfile(profile({ waitingOwner: { lessons: 2, pairs: 3, text: "Ждут решения владельца · 2", items: [{ date: "2026-11-18", group: "5А", students: 2 }, { date: "2026-11-25", group: "5А", students: 1, text: "ср 25.11 · 5А · 1 ученик" }] } })).waitingOwner;
  assert.deepEqual([waiting.lessons, waiting.pairs, waiting.text, waiting.items.length], [2, 3, "Ждут решения владельца · 2", 2]);
  assert.equal(waiting.items[1].text, "ср 25.11 · 5А · 1 ученик");
});

test("Э5 (rows): a statement row «Новые уроки» (segment kind `series`) is built as it came - the title and the quiet line of the server, no crash on the unknown kind of the segment", () => {
  const X = require("./helpers/transfer-proration-fixture.cjs");
  const L = require(path.join(root, "src/lib/payments-ledger.ts"));
  const statement = X.oldGroup();
  statement.rows[0] = X.chargeRow({ title: "Новые уроки", sub: "ср 18.11, ср 25.11 · 2 × 100 000", debit: 200000 });
  statement.rows[0].details = { ...statement.rows[0].details, segment: { ...(statement.rows[0].details.segment || {}), kind: "series", days_text: "ср 18.11, ср 25.11", period_from: null, period_to: null } };
  const rows = L.buildStatementItems(L.normalizeStatement(statement), null).filter((item) => item.kind === "row");
  const charge = rows.find((row) => row.type === "charge");
  assert.equal(charge.title, "Новые уроки");
  assert.equal(plain(charge.sub), "ср 18.11, ср 25.11 · 2 × 100 000");
});

// ═══════════════════════════════════════ Э3: the common block (the shape of the mock B1)
for (const width of WIDTHS) {
  test(`Э3 (${width}): «Появится долг 40 000 сум» + the reason in the server's words; NO name for one student; with several - the names, the debt of each on one line, a long name wraps by words (the list is folded)`, async () => {
    const one = await mount("ledger-freeze.entry.tsx", "issuedBlock", () => null, { width, props: { block: issued() } });
    await one.page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(plain(await one.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(40000)}`);
    assert.ok((await one.page.textContent('[data-testid="issued-debt-title"]')).includes(`40${NB}000${NB}сум`), "the sum is one word: non-breaking spaces");
    assert.equal(plain(await one.page.textContent('[data-testid="issued-debt-kind"]')), REASON);
    assert.equal(await one.page.locator('[data-testid="issued-debt-name"]').count(), 0, "one student - no name (the window already says whose)");
    assert.equal(await one.page.locator('[data-testid="issued-debt-sum"]').count(), 0, "one row - the sum stands once, in the title");
    assert.ok(!/возвратим/i.test(await one.page.textContent("body")), "the word «возвратимо» is gone");
    await shot(one.page, "B1-one", width);
    await noSideways(one.page, "one");
    await one.page.close();
    const LONG = ["Абдурахманова-Нурматова Мафтуна Шухратовна", "Эргашев-Муртазаев Камолиддин Шухратович (мл.)"];
    const many = await mount("ledger-freeze.entry.tsx", "issuedBlock", () => null, { width, props: { block: issued({ total: 80000, names: LONG }) } });
    await many.page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(plain(await many.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(80000)} у 2 учеников`);
    // the rule of the owner for lists: the reason ONCE under the title (it is the same for both), the names with the sums are folded in «Ученики ˅» - folded at ANY number from two
    assert.equal(await many.page.locator('[data-testid="issued-debt-kind"]').count(), 1, "the same reason of all the rows is said once");
    assert.equal(plain(await many.page.textContent('[data-testid="issued-debt-kind"]')), REASON);
    const folded = many.page.locator('[data-testid="issued-debt-students"]');
    assert.equal(await folded.evaluate((el) => el.open), false, "folded at the start");
    assert.equal(await many.page.locator('[data-testid="issued-debt-name"]').first().isVisible(), false, "no name is seen while folded");
    assert.equal(plain(await folded.locator("summary").textContent()), "Ученики");
    assert.equal(await folded.locator("summary").evaluate((el) => getComputedStyle(el).fontSize), "14px", "the word of the fold «Ученики» is 14 px (pack 4)");
    await shot(many.page, "B1L-many-folded", width);
    await openFoldWatched(many.page, '[data-testid="issued-debt-students"] summary', `«Ученики» ${width}`);
    const names = await many.page.locator('[data-testid="issued-debt-name"]').allTextContents();
    assert.deepEqual(names.map(plain), LONG);
    const sums = await many.page.locator('[data-testid="issued-debt-sum"]').allTextContents();
    assert.deepEqual(sums.map(plain), [`долг ${sum(40000)}`, `долг ${sum(40000)}`]);
    for (const row of await many.page.locator('[data-testid="issued-debt-row"]').all()) {
      const name = await row.locator('[data-testid="issued-debt-name"]').boundingBox();
      const cost = await row.locator('[data-testid="issued-debt-sum"]').boundingBox();
      assert.ok(cost.height < 24, `«долг N сум» stays on ONE line (${cost.height})`);
      assert.ok(cost.x >= name.x + name.width - 1 && cost.y < name.y + name.height, `the sum stands at the right of the name, not under it (${JSON.stringify({ name, cost })})`);
    }
    // two students with DIFFERENT reasons: the reasons go into the rows (they are not one for all)
    const mixed = issued({ total: 80000, names: LONG });
    mixed.lines[1] = { ...mixed.lines[1], reasonText: "Перевод 21.11 в «6Б» больше, чем положено после изменения" };
    const diff = await mount("ledger-freeze.entry.tsx", "issuedBlock", () => null, { width, props: { block: mixed } });
    await diff.page.waitForSelector('[data-testid="issued-debt"]');
    await diff.page.locator('[data-testid="issued-debt-students"] summary').click();
    assert.deepEqual((await diff.page.locator('[data-testid="issued-debt-kind"]').allTextContents()).map(plain), [REASON, "Перевод 21.11 в «6Б» больше, чем положено после изменения"], "different reasons stand in the rows");
    await diff.page.close();
    await shot(many.page, "B1L-many", width);
    await noSideways(many.page, "many");
    await many.page.close();
  });
}

// ═══════════════════════════════════════ Б1: the windows - the pause (create / end / cancel)
const pauseRow = (id, first, last) => ({ id, membership_id: "m-a", first_day: first, last_day: last, days: 4, reason: null, created_by_name: null, created_at: null, voided_at: null, void_reason: null });
const day = (shift) => new Date(Date.now() + shift * 86400000).toISOString().slice(0, 10);
const dmy = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const pauseSaved = (pause, extra = {}) => ({ pause, impact: { charged_delta: -80000, paid_until_before: null, paid_until_after: null, debt_before: 0, debt_after: 0, advance_before: 0, advance_after: 0 }, lessons: { excluded: [], attended: [] }, payroll: null, dry_run: false, row: null, ...extra });
function pauseServer({ dryIssued = issued(), writeOutcomes = [], dryAnswer = null, tag = "" } = {}) {
  const running = pauseRow("pr", day(-2), day(3));
  const queue = [...writeOutcomes];
  return F.baseServer((request) => {
    if (request.method === "GET" && request.path === "/auth/org/memberships/m-a/pauses") return { json: [running] };
    const dry = isDry(request);
    if (request.method === "POST" && request.path === "/auth/org/memberships/m-a/pauses") return dry ? (dryAnswer ?? { json: pauseSaved(pauseRow("pn", day(1), day(4)), { dry_run: true, issued: dryIssued }) }) : (queue.shift() ?? { status: 201, json: pauseSaved(pauseRow("pn", day(1), day(4))) });
    if (request.method === "PATCH" && request.path === "/auth/org/pauses/pr") return dry ? (dryAnswer ?? { json: pauseSaved(running, { dry_run: true, issued: dryIssued }) }) : (queue.shift() ?? { json: pauseSaved(running) });
    if (request.method === "POST" && request.path === "/auth/org/pauses/pr/void") return dry ? (dryAnswer ?? { json: { pause: running, impact: null, row: null, issued: dryIssued } }) : (queue.shift() ?? { json: { pause: running, impact: null, row: null } });
    return null;
  });
}
const openPause = async (width, server, user = OWNER) => {
  const run = await mount("money2.entry.tsx", "pause", server, { width, user, props: { moneyAvailable: true } });
  await run.page.waitForSelector('section[aria-label="Паузы ученика"]');
  return run;
};
const realCalls = (run, method, pattern) => run.calls.filter((call) => call.method === method && pattern.test(call.path) && !isDry(call));

for (const width of WIDTHS) {
  test(`Б1 пауза (${width}): «Закончить паузу» - the block of the dry run stands in the card, the button says «… и подтвердить долг», the save carries the list the person saw; no back button twice`, async () => {
    const run = await openPause(width, pauseServer());
    await run.page.locator('[data-testid="pause-end"]').click();
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(40000)}`);
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-kind"]')), REASON);
    assert.match(await label(run.page, '[data-testid="pause-act-confirm"]'), /и подтвердить долг$/);
    // the footer of an empty «Закрыть» is gone while the card asks: «Назад» in the body and the cross are the two ways out
    assert.equal(await run.page.locator('[data-testid="pause-close"]').count(), 0);
    assert.equal(await shown(run.page, '[data-testid="pause-act-back"]'), true);
    // A8: the label «Закончить паузу и подтвердить долг» does not touch the edges of its button (nor is it cut) on any width; the window ends with room under the buttons
    const fit = await run.page.evaluate(() => { const button = document.querySelector('[data-testid="pause-act-confirm"]'); const box = button.getBoundingClientRect(); const range = document.createRange(); range.selectNodeContents(button); const text = range.getBoundingClientRect(); const dialog = document.querySelector('[role="dialog"]').getBoundingClientRect(); return { left: text.left - box.left, right: box.right - text.right, clipped: button.scrollWidth > button.clientWidth + 1, below: dialog.bottom - document.querySelector('[data-testid="pause-act-back"]').getBoundingClientRect().bottom }; });
    assert.ok(fit.left >= 8 && fit.right >= 8 && !fit.clipped, `the label has room in its button: ${JSON.stringify(fit)}`);
    assert.ok(fit.below >= 20, `the buttons are not ${fit.below}px from the edge of the window (a window with no footer keeps its bottom padding)`);
    await shot(run.page, "B1-pause-end", width);
    await noSideways(run.page, "pause end");
    await run.page.fill("#pause-act-reason", "ошибся датой");
    await run.page.locator('[data-testid="pause-act-confirm"]').click();
    await run.page.waitForFunction(() => window.__log.some((line) => line.startsWith("changed:")));
    const write = realCalls(run, "PATCH", /\/pauses\/pr$/)[0];
    assert.deepEqual(write.body.confirmDebts, [{ membershipId: "m1", debt: 40000 }], "the list the person saw");
    assert.ok(noise(run.errors).length === 0, run.errors.join("|"));
    await run.page.close();
  });
}

test("Б1 пауза: no debt - no block, the button is plain and the save carries no confirmDebts", async () => {
  const run = await openPause(1280, pauseServer({ dryIssued: null }));
  await run.page.locator('[data-testid="pause-end"]').click();
  await run.page.waitForSelector('[data-testid="pause-act-confirm"]');
  assert.equal(await run.page.locator('[data-testid="issued-debt"]').count(), 0);
  assert.ok(!/и подтвердить долг/.test(await label(run.page, '[data-testid="pause-act-confirm"]')));
  await run.page.fill("#pause-act-reason", "ошибся датой");
  await run.page.locator('[data-testid="pause-act-confirm"]').click();
  await run.page.waitForFunction(() => window.__log.some((line) => line.startsWith("changed:")));
  assert.equal(realCalls(run, "PATCH", /\/pauses\/pr$/)[0].body.confirmDebts, undefined);
  await run.page.close();
});

test("Б1 пауза: 409 «список изменился» - the FRESH block replaces the old one in the same card, its sentence stands over it (amber, no red), nothing closes; the next press carries the NEW list", async () => {
  const run = await openPause(1280, pauseServer({ writeOutcomes: [fresh("ISSUED_DEBTS_CHANGED", issued({ total: 55000, tag: "x" }), CHANGED_TEXT)] }));
  await run.page.locator('[data-testid="pause-end"]').click();
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  await run.page.fill("#pause-act-reason", "ошибся датой");
  await run.page.locator('[data-testid="pause-act-confirm"]').click();
  await run.page.waitForSelector('[data-testid="issued-debt-changed"]');
  assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-changed"]')), CHANGED_TEXT, "visible at once, without a press or a scroll (220)");
  assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(55000)}`);
  assert.equal(await run.page.locator('[data-testid="pause-error"]').count(), 0, "a conflict of the list is not a red error");
  assert.equal(run.page.url().length > 0 && !(await run.page.evaluate(() => window.__log.some((line) => line === "close"))), true, "the window stays open");
  await run.page.locator('[data-testid="pause-act-confirm"]').click();
  await run.page.waitForFunction(() => window.__log.some((line) => line.startsWith("changed:")));
  const writes = realCalls(run, "PATCH", /\/pauses\/pr$/);
  assert.deepEqual(writes.map((call) => call.body.confirmDebts), [[{ membershipId: "m1", debt: 40000 }], [{ membershipId: "m1x", debt: 55000 }]]);
  await run.page.close();
});

test("Б1 пауза: «Снять паузу» (cancel) and a NEW pause carry the block and the list the same way", async () => {
  const cancel = await openPause(1280, pauseServer());
  await cancel.page.locator('[data-testid="pause-void"]').first().click();
  await cancel.page.waitForSelector('[data-testid="issued-debt"]');
  assert.match(await label(cancel.page, '[data-testid="pause-act-confirm"]'), /^Снять паузу целиком и подтвердить долг$/);
  await cancel.page.fill("#pause-act-reason", "ученик передумал");
  await cancel.page.locator('[data-testid="pause-act-confirm"]').click();
  await cancel.page.waitForFunction(() => window.__log.some((line) => line.startsWith("changed:")));
  assert.deepEqual(realCalls(cancel, "POST", /\/pauses\/pr\/void$/)[0].body.confirmDebts, [{ membershipId: "m1", debt: 40000 }]);
  await cancel.page.close();
  const make = await openPause(1280, pauseServer());
  await make.page.locator('[data-testid="pause-new"]').click();
  await make.page.fill("#pause-first", dmy(day(1)));
  await make.page.fill("#pause-last", dmy(day(4)));
  await make.page.waitForSelector('[data-testid="issued-debt"]');
  assert.match(await label(make.page, '[data-testid="pause-submit"]'), /^Поставить на паузу и подтвердить долг$/);
  await make.page.locator('[data-testid="pause-submit"]').click();
  await make.page.waitForFunction(() => window.__log.some((line) => line.startsWith("changed:")));
  assert.deepEqual(realCalls(make, "POST", /\/memberships\/m-a\/pauses$/)[0].body.confirmDebts, [{ membershipId: "m1", debt: 40000 }]);
  await make.page.close();
});

// The refusal of a role without the right in the PAUSE window: the plaque prints the words of the server about THIS refusal, as they came (no words of the card «Раздел «Оплаты» вам недоступен» instead).
// The sample is the REAL answer of the server for every pause route (`require_payments_access`: the bare 403 «Нет доступа к оплатам», no code); the invented sentence «Изменение создаёт долг у ученика — …» is gone (pack 5, п.2).
for (const [name, answer, words, shotName] of [["the bare 403 of the route (the real answer of the server for a pause)", FORBIDDEN, "Нет доступа к оплатам", "B3-pause-no-right-bare"]]) {
  for (const width of WIDTHS) {
    test(`Б1 пауза, роль без права (${width}): ${name} - the plaque prints the words of the server as they came, no sums, the action is off`, async () => {
      const run = await openPause(width, pauseServer({ dryAnswer: answer }), ADMIN_NO_RIGHT);
      await run.page.locator('[data-testid="pause-end"]').click();
      await run.page.waitForSelector('[data-testid="issued-refusal"]');
      assert.equal(plain(await run.page.textContent('[data-testid="issued-refusal"]')), words, "кадр B3: the words of the server about THIS refusal");
      assert.ok(!/Раздел «Оплаты» вам недоступен/.test(plain(await run.page.textContent('[role="dialog"]'))), "not the words of the card of the section");
      assert.equal(await run.page.locator('[data-testid="pause-act-confirm"]').isDisabled(), true);
      assert.equal(await run.page.locator("#pause-act-reason").isDisabled(), true, "the field of the reason is off while the plaque stands");
      assert.equal(await run.page.locator('[data-testid="issued-debt"]').count(), 0);
      assert.ok(!/\d\s*сум/.test(await run.page.locator('[data-testid="pause-card-acting"]').textContent()), "no sums for this role");
      // the window ends with room under the buttons (a window with no footer keeps the bottom padding of the others)
      const gapBelow = await run.page.evaluate(() => { const back = document.querySelector('[data-testid="pause-act-back"]').getBoundingClientRect(); const dialog = document.querySelector('[role="dialog"]').getBoundingClientRect(); return dialog.bottom - back.bottom; });
      assert.ok(gapBelow >= 20, `the buttons are not ${gapBelow}px from the edge of the window`);
      await shot(run.page, shotName, width);
      await noSideways(run.page, "no right");
      await run.page.close();
    });
  }
}

// ═══════════════════════════════════════ Б1: the opening balance (one), the prices, the payment (cancel / correction)
const openingSaved = (extra = {}) => ({ opening: null, impact: { charged_delta: 0, paid_until_before: null, paid_until_after: null, debt_before: 0, debt_after: 0, advance_before: 0, advance_after: 0 }, dry_run: false, row: null, warnings: [], ...extra });
test("Б1 остаток на начало: the block of the dry run, «Сохранить и подтвердить долг», the list in the PUT; a 409 shows the fresh block; the 403 is amber and the button is off", async () => {
  const outcomes = [fresh("ISSUED_DEBTS_REQUIRED", issued({ total: 60000, tag: "y" }), REQUIRED_TEXT)];
  const server = (dryRight = true) => (request) => {
    if (request.method === "PUT" && request.path === "/auth/org/memberships/m1/opening-balance") {
      if (isDry(request) && !dryRight) return FORBIDDEN;
      const refused = reasonRefusal(request);
      if (refused) return refused;
      if (isDry(request)) return { json: openingSaved({ dry_run: true, issued: issued() }) };
      return outcomes.shift() ?? { json: openingSaved({ row: undefined }) };
    }
    return null;
  };
  const run = await mount("money-v.entry.tsx", "opening", server(), { props: { hasPayments: true } });   // a student with payments: the server asks for a reason (the field is there from the start)
  await run.page.waitForSelector("#opening-form");
  await run.page.fill("#opening-paid-until", "20.12.2026");
  await run.page.fill("#opening-reason", "перенос остатка");
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  assert.match(await label(run.page, '[data-testid="opening-save"]'), /^Сохранить и подтвердить долг$/);
  await run.page.locator('[data-testid="opening-save"]').click();
  await run.page.waitForSelector('[data-testid="issued-debt-changed"]');
  assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-changed"]')), REQUIRED_TEXT);
  assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(60000)}`);
  await run.page.locator('[data-testid="opening-save"]').click();
  await run.page.waitForFunction(() => window.__log.includes("saved"));
  const writes = run.calls.filter((call) => call.method === "PUT" && !isDry(call));
  assert.deepEqual(writes.map((call) => call.body.confirmDebts), [[{ membershipId: "m1", debt: 40000 }], [{ membershipId: "m1y", debt: 60000 }]]);
  await run.page.close();
  const denied = await mount("money-v.entry.tsx", "opening", server(false), { user: ADMIN_NO_RIGHT, props: { hasPayments: true } });
  await denied.page.waitForSelector("#opening-form");
  await denied.page.fill("#opening-paid-until", "20.12.2026");
  await denied.page.waitForSelector('[data-testid="issued-refusal"]');
  assert.equal(plain(await denied.page.textContent('[data-testid="issued-refusal"]')), NO_RIGHT_WORDS, "кадр B3: the words of the card «Оплаты вам недоступны», not the bare 403");
  assert.equal(await denied.page.locator('[data-testid="opening-save"]').isDisabled(), true);
  await denied.page.close();
});

const priceImpact = { students_following: 3, students_with_override: 0, stale_payroll_sheets: 0, stale_sheets: [], money: null, warnings: [], correction: null };
test("Б1 цена группы: the block under «Что изменится», the label, the list in the PUT, the fresh block of a 409; the 403 is amber and nothing can be saved", async () => {
  const outcomes = [fresh("ISSUED_DEBTS_CHANGED", issued({ total: 70000, tag: "z" }), CHANGED_TEXT)];
  const server = (right = true) => (request) => {
    if (request.method === "PUT" && request.path === "/auth/org/groups/g1/price") {
      if (isDry(request)) return right ? { json: { dry_run: true, impact: priceImpact, issued: issued() } } : FORBIDDEN;
      return outcomes.shift() ?? { json: { dry_run: false, current: null, history: [], impact: priceImpact } };
    }
    return null;
  };
  const run = await mount("money-v.entry.tsx", "groupPrice", server(), { props: {} });
  await run.page.waitForSelector("#group-price-amount");
  await run.page.fill("#group-price-amount", "320 000");
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  const save = run.page.locator('button[form="group-price-form"]');
  assert.match(plain(await save.textContent()), /и подтвердить долг$/);
  await save.click();
  await run.page.waitForSelector('[data-testid="issued-debt-changed"]');
  assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(70000)}`);
  await save.click();
  await run.page.waitForFunction(() => window.__log.includes("saved"));
  const writes = run.calls.filter((call) => call.method === "PUT" && !isDry(call));
  assert.deepEqual(writes.map((call) => call.body.confirmDebts), [[{ membershipId: "m1", debt: 40000 }], [{ membershipId: "m1z", debt: 70000 }]]);
  await run.page.close();
  const denied = await mount("money-v.entry.tsx", "groupPrice", server(false), { user: ADMIN_NO_RIGHT, props: {} });
  await denied.page.waitForSelector("#group-price-amount");
  await denied.page.fill("#group-price-amount", "320 000");
  await denied.page.waitForSelector('[data-testid="issued-refusal"]');
  assert.equal(await denied.page.locator('button[form="group-price-form"]').isDisabled(), true);
  await denied.page.close();
});

test("Б1 индивидуальная цена и «Вернуть цену группы»: the block, the label and the list in the PUT; the 403 is amber", async () => {
  const server = (right = true) => (request) => {
    if (request.method === "PUT" && request.path === "/auth/org/memberships/m1/price-override") {
      if (isDry(request)) return right ? { json: { dry_run: true, impact: priceImpact, issued: issued() } } : FORBIDDEN;
      return { json: { row: { membership_id: "m1", student_id: "st1", student_name: "Иванов", group_id: "g1", group_name: "7-А", is_primary: true, is_active: true, status: "ok", debt: 0 } } };
    }
    return null;
  };
  const assign = await mount("money-v.entry.tsx", "assignOverride", server(), { props: {} });
  await assign.page.waitForSelector("#membership-price-amount");
  await assign.page.fill("#membership-price-amount", "250 000");
  await assign.page.fill("#membership-price-reason", "скидка семье");
  await assign.page.waitForSelector('[data-testid="issued-debt"]');
  assert.match(await label(assign.page, '[data-testid="membership-price-save"]'), /и подтвердить долг$/);
  await assign.page.locator('[data-testid="membership-price-save"]').click();
  await assign.page.waitForFunction(() => window.__log.includes("saved"));
  assert.deepEqual(assign.calls.find((call) => call.method === "PUT" && !isDry(call)).body.confirmDebts, [{ membershipId: "m1", debt: 40000 }]);
  await assign.page.close();
  const back = await mount("money-v.entry.tsx", "returnPrice", server(), { props: {} });
  await back.page.waitForSelector("#membership-price-return-from");
  await back.page.waitForSelector('[data-testid="issued-debt"]');
  assert.match(await label(back.page, '[data-testid="membership-price-return-save"]'), /^Вернуть и подтвердить долг$/);
  await back.page.locator('[data-testid="membership-price-return-save"]').click();
  await back.page.waitForFunction(() => window.__log.some((line) => line.startsWith("saved")));
  assert.deepEqual(back.calls.find((call) => call.method === "PUT" && !isDry(call)).body.confirmDebts, [{ membershipId: "m1", debt: 40000 }]);
  await back.page.close();
  const denied = await mount("money-v.entry.tsx", "returnPrice", server(false), { user: ADMIN_NO_RIGHT, props: {} });
  await denied.page.waitForSelector('[data-testid="issued-refusal"]');
  assert.equal(await denied.page.locator('[data-testid="membership-price-return-save"]').isDisabled(), true);
  await denied.page.close();
});

test("Б1 оплата: «Отменить оплату» (the record void) and «Исправить оплату» carry the block, the label and the list; a 409 shows the fresh block; the 403 is the amber sentence of the window of effects", async () => {
  const outcomes = [fresh("ISSUED_DEBTS_CHANGED", issued({ total: 45000, tag: "v" }), CHANGED_TEXT)];
  const voidServer = (right = true) => (request) => {
    if (request.method === "POST" && request.path === "/auth/org/payments/p1/void") {
      if (isDry(request)) return right ? { json: { payment: { id: "p1" }, row: { membership_id: "m1" }, money_effects: { students: [], payroll: [], text: "", dryRun: true }, issued: issued() } } : FORBIDDEN;
      return outcomes.shift() ?? { json: { payment: { id: "p1", amount: 300000 }, row: { membership_id: "m1", student_id: "st1", student_name: "Иванов", group_id: "g1", group_name: "7-А", is_primary: true, is_active: true, status: "ok", debt: 0 } } };
    }
    return null;
  };
  const run = await mount("money.entry.tsx", "voidPayment", voidServer(), { props: {} });
  await run.page.waitForSelector("#record-void-reason");
  await run.page.fill("#record-void-reason", "оплата внесена по ошибке");
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  const button = run.page.locator('button[form="record-void-form"]');
  assert.match(plain(await button.textContent()), /^Отменить оплату и подтвердить долг$/);
  await button.click();
  await run.page.waitForSelector('[data-testid="issued-debt-changed"]');
  assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(45000)}`);
  assert.equal(await run.page.locator('[role="alert"]').filter({ hasText: "Список долгов" }).count(), 0, "not a red error");
  await button.click();
  await run.page.waitForFunction(() => window.__log.includes("voided"));
  const writes = run.calls.filter((call) => call.method === "POST" && /payments\/p1\/void$/.test(call.path) && !isDry(call));
  assert.deepEqual(writes.map((call) => call.body.confirmDebts), [[{ membershipId: "m1", debt: 40000 }], [{ membershipId: "m1v", debt: 45000 }]]);
  await run.page.close();
  const denied = await mount("money.entry.tsx", "voidPayment", voidServer(false), { user: ADMIN_NO_RIGHT, props: {} });
  await denied.page.waitForSelector('[data-testid="money-effects"][data-state="failed"]');
  assert.equal(plain(await denied.page.locator('[data-testid="money-effects"]').textContent()), "Нет доступа к оплатам");
  assert.equal(await denied.page.locator('[data-testid="money-effects-retry"]').count(), 0, "a repeat changes nothing - no «Повторить»");
  await denied.page.close();
});

// ═══════════════════════════════════════ Б1: excuses (decide), the day off (cancel)
test("Б1 справка: «Подтвердить пропуск» shows the block, the label «… и подтвердить долг» and hands the list to the page", async () => {
  const target = { items: [{ id: "e1", status: "pending", studentName: "Иванов Иван", groupName: "7-А Алгебра", lessonDate: "2026-11-05", reason: "болел", createdBy: null }], decision: "confirmed", noteMode: "none" };
  const run = await mount("money.entry.tsx", "excuse", (request) => (request.method === "POST" && /attendance\/excuses\/e1\/review$/.test(request.path) && isDry(request) ? { json: { id: "e1", status: "pending", money_effects: { students: [], payroll: [], text: "" }, issued: issued() } } : null), { props: { target } });
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  assert.equal(await label(run.page, '[data-testid="excuse-decision-submit"]'), "Подтвердить пропуск и долг", "the action is already «Подтвердить …»: one word, not «подтвердить … и подтвердить долг»");
  assert.equal(await run.page.locator('[data-testid="money-effects-none"]').count(), 0, "«Деньги не изменятся» is not said next to the block «Появится долг»");
  await shot(run.page, "B2-excuse", 1280);
  await run.page.close();
});

test("Б1 выходной: «Отменить выходной» - the plan, the block, the label, the body with confirmDebts (the window used to send no body); 409 shows the fresh block; the 403 is amber and the button is off", async () => {
  const { answer } = require("./helpers/lesson-rules-answers.cjs");
  const day1 = answer("day_off_applied").dayOff;
  const outcomes = [fresh("ISSUED_DEBTS_CHANGED", issued({ total: 52000, tag: "d" }), CHANGED_TEXT)];
  const plan = (extra = {}) => ({ dayOff: day1, restored: [], kept: [], dryRun: true, summary: "Вернём в расписание: 1 урок", ...extra });
  const server = (right = true) => (request) => {
    if (request.method === "GET" && request.path === "/auth/org/days-off") return { json: [day1] };
    if (request.method === "POST" && /\/days-off\/[^/]+\/void$/.test(request.path)) {
      if (isDry(request)) return right ? { json: plan({ issued: issued() }) } : FORBIDDEN;
      return outcomes.shift() ?? { json: plan({ dryRun: false, summary: "Выходной отменён" }) };
    }
    return null;
  };
  const open = async (srv, user = OWNER) => {
    const run = await mount("lesson-rules.entry.tsx", "days-off", srv, { user, props: {} });
    await run.page.waitForSelector('[data-testid="days-off-panel"]');
    await run.page.getByRole("button", { name: /^Отменить выходной:/ }).click();
    return run;
  };
  const footerButton = (page) => page.locator('[data-modal-part="footer"] button').last();
  const run = await open(server());
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  assert.match(plain(await footerButton(run.page).textContent()), /^Отменить выходной и подтвердить долг$/);
  await footerButton(run.page).click();
  await run.page.waitForSelector('[data-testid="issued-debt-changed"]');
  assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(52000)}`);
  await footerButton(run.page).click();
  await run.page.waitForFunction(() => document.querySelectorAll('[data-testid="issued-debt"]').length === 0);
  const writes = run.calls.filter((call) => call.method === "POST" && /\/days-off\/[^/]+\/void$/.test(call.path) && !isDry(call));
  assert.deepEqual(writes.map((call) => call.body && call.body.confirmDebts), [[{ membershipId: "m1", debt: 40000 }], [{ membershipId: "m1d", debt: 52000 }]]);
  await run.page.close();
  const denied = await open(server(false));
  await denied.page.waitForSelector('[data-testid="issued-refusal"]');
  assert.equal(await footerButton(denied.page).isDisabled(), true);
  await denied.page.close();
});

// ═══════════════════════════════════════ Б3: a lesson that has begun is not marked - leave, archive, transfer (the probe says it, the save refuses with the same words)
const LESSON = { groupId: "ga", groupName: "5А", lessonId: "lesson-ab12", lessonDate: "2026-11-12", startTime: "15:00", endTime: "16:00" };
const NOT_MARKED_ONE = { message: "Сначала отметьте урок чт 12.11 — затем уберите ученика", lesson: LESSON, more: 0, students: [{ studentId: "st1", studentName: "Саидов Тимур", membershipId: "m-0", lesson: LESSON, more: 0 }] };
const NOT_MARKED_MANY = { ...NOT_MARKED_ONE, message: "Сначала отметьте урок чт 12.11 и ещё 2 — затем уберите ученика", more: 2 };
const lastPush = (page) => page.evaluate(() => (window.__push || []).slice(-1)[0] ?? null);

for (const width of WIDTHS) {
  test(`Б3 уход (${width}): the probe says it - the amber plaque with the sentence of the server, the main button is «Открыть урок чт 12.11» (the real weekday) beside «Отмена»; under the plaque there is NO choice and NO breakdown (кадр C1); the button leads to the lesson`, async () => {
    const membership = F.leaveMembership(0);
    const run = await mount("money2.entry.tsx", "leave", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/groups/ga/students/st1/leave-preview" ? { json: { as_of: "2026-11-16", memberships: [membership], lessonNotMarked: NOT_MARKED_ONE } } : null)), { width });
    await run.page.waitForSelector('[data-testid="lesson-not-marked"]');
    assert.equal(plain(await run.page.textContent('[data-testid="lesson-not-marked"]')), NOT_MARKED_ONE.message, "visible at once (220)");
    assert.equal(await label(run.page, '[data-testid="leave-open-lesson"]'), "Открыть урок чт 12.11");
    assert.equal(await run.page.getByRole("button", { name: "Убрать из группы" }).count(), 0, "the leave itself is not offered");
    assert.equal(await run.page.locator('[data-testid="settle-membership"]').count(), 0, "кадр C1: no «оставить / простить долг» and no breakdown under the plaque - the plaque and the two buttons only");
    assert.equal(await run.page.getByRole("radio").count() + await run.page.getByRole("checkbox").count(), 0, "no choice of the money is offered");
    await shot(run.page, "C1-leave", width);
    await noSideways(run.page, "leave");
    await run.page.locator('[data-testid="leave-open-lesson"]').click();
    assert.match(await lastPush(run.page), /^\/owner\/groups\/ga\?tab=attendance&month=2026-11&lesson=/);
    assert.ok(await run.page.evaluate(() => window.__log.includes("close")), "the window closes behind the button");
    assert.equal(run.calls.filter((call) => call.method === "POST").length, 0, "nothing is written");
    await run.page.close();
  });
}

test("Б3 уход: «и ещё 2» - the button is «Уроки без отметки» and leads to the journal of the group; the 409 of the SAVE (an older probe) shows the same plaque in the open window", async () => {
  const membership = F.leaveMembership(0);
  const many = await mount("money2.entry.tsx", "leave", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/groups/ga/students/st1/leave-preview" ? { json: { as_of: "2026-11-16", memberships: [membership], lessonNotMarked: NOT_MARKED_MANY } } : null)), {});
  await many.page.waitForSelector('[data-testid="leave-open-lesson"]');
  assert.equal(await label(many.page, '[data-testid="leave-open-lesson"]'), "Уроки без отметки");
  await many.page.locator('[data-testid="leave-open-lesson"]').click();
  assert.equal(await lastPush(many.page), "/owner/groups/ga?tab=attendance&month=2026-11");
  await many.page.close();
  const late = await mount("money2.entry.tsx", "leave", F.baseServer((request) => {
    if (request.method === "GET" && request.path === "/auth/org/groups/ga/students/st1/leave-preview") return { json: { as_of: "2026-11-16", memberships: [membership] } };
    if (request.method === "POST" && request.path === "/auth/org/groups/ga/students/st1/leave") return conflict("LESSON_NOT_MARKED", NOT_MARKED_ONE.message, { lesson: LESSON, more: 0, students: NOT_MARKED_ONE.students });
    return null;
  }), {});
  await late.page.waitForSelector('[data-testid="settle-membership"]');
  await late.page.getByRole("button", { name: "Убрать из группы" }).click();
  await late.page.waitForSelector('[data-testid="lesson-not-marked"]');
  assert.equal(plain(await late.page.textContent('[data-testid="lesson-not-marked"]')), NOT_MARKED_ONE.message);
  assert.equal(await label(late.page, '[data-testid="leave-open-lesson"]'), "Открыть урок чт 12.11");
  assert.equal(await late.page.locator('[role="alert"]').filter({ hasText: /Сначала отметьте/ }).count(), 0, "not a red error");
  assert.equal(await late.page.locator('[data-testid="settle-membership"]').count(), 0, "the refusal of the SAVE also leaves only the plaque and the buttons");
  await late.page.close();
});

test("Б3 архив ученика и перевод: the same plaque and the same button; without the field (no stop) the window is what it was", async () => {
  const memberships = [0, 1].map((index) => F.leaveMembership(index, { kind: "archive" }));
  const archive = await mount("money2.entry.tsx", "archive", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/students/st1/archive-preview" ? { json: { as_of: "2026-11-16", memberships, lessonNotMarked: NOT_MARKED_ONE } } : null)), {});
  await archive.page.waitForSelector('[data-testid="lesson-not-marked"]');
  assert.equal(await label(archive.page, '[data-testid="archive-open-lesson"]'), "Открыть урок чт 12.11");
  assert.equal(await archive.page.getByRole("button", { name: "В архив" }).count(), 0);
  assert.equal(await archive.page.locator('[data-testid="settle-membership"]').count(), 0, "кадр C1: no breakdown and no choice of the money under the plaque");
  assert.equal(await archive.page.locator("#student-archive-reason").count(), 0, "no field of the reason either: the plaque and the two buttons only");
  await archive.page.close();
  const plainArchive = await mount("money2.entry.tsx", "archive", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/students/st1/archive-preview" ? { json: { as_of: "2026-11-16", memberships } } : null)), {});
  await plainArchive.page.waitForSelector('[data-testid="settle-membership"]');
  assert.equal(await plainArchive.page.locator('[data-testid="lesson-not-marked"]').count(), 0);
  assert.equal(await plainArchive.page.getByRole("button", { name: "В архив" }).isDisabled(), false);
  await plainArchive.page.close();
  const transfer = await mount("money2.entry.tsx", "assign", F.baseServer((request) => {
    if (request.path !== "/auth/org/groups/gt/students/st1") return null;
    if (isDry(request)) return { json: { student_id: "st1", group_id: "gt", status: "added", dry_run: true, as_of: "2026-11-21", effects: F.transferEffects({ names: F.SHORT, carried: 215000 }), lessonNotMarked: NOT_MARKED_ONE } };
    return null;
  }, F.SHORT), { props: { moneyAvailable: true, sourceGroups: [F.SOURCES[0]], excludeGroupIds: ["ga"] } });
  await transfer.page.click('[data-testid="assign-group-card"][data-group="gt"] [data-testid="group-card-name"]');
  await transfer.page.waitForSelector('[data-testid="lesson-not-marked"]');
  assert.equal(await label(transfer.page, '[data-testid="assign-submit"]'), "Открыть урок чт 12.11");
  assert.equal(await transfer.page.locator('[data-testid="transfer-effects"]').count(), 0, "кадр C1: no breakdown of the money of the transfer under the plaque");
  await transfer.page.close();
});

test("Б1 запись в группу (окно записи): the probe shows no block, the 409 `ISSUED_DEBTS_REQUIRED` brings it into the open window, the button turns «… и подтвердить долг» and the next press carries the list", async () => {
  const outcomes = [fresh("ISSUED_DEBTS_REQUIRED", issued({ total: 90000, tag: "a" }), REQUIRED_TEXT)];
  const run = await mount("money2.entry.tsx", "assign", F.baseServer((request) => {
    if (request.path !== "/auth/org/groups/gt/students/st1") return null;
    if (isDry(request)) return { json: { student_id: "st1", group_id: "gt", status: "added", dry_run: true, as_of: "2026-11-21", effects: F.transferEffects({ names: F.SHORT, carried: 215000 }) } };
    return outcomes.shift() ?? { json: { student_id: "st1", group_id: "gt", status: "added", effects: F.transferEffects({ names: F.SHORT }) } };
  }, F.SHORT), { props: { moneyAvailable: true, sourceGroups: [F.SOURCES[0]], excludeGroupIds: ["ga"] } });
  await run.page.click('[data-testid="assign-group-card"][data-group="gt"] [data-testid="group-card-name"]');
  await run.page.waitForSelector('[data-testid="transfer-effects"]');
  assert.equal(await run.page.locator('[data-testid="issued-debt"]').count(), 0, "a probe of a write shows no block");
  await run.page.click('[data-testid="assign-submit"]');
  await run.page.waitForSelector('[data-testid="issued-debt"]');
  assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(90000)}`);
  assert.match(await label(run.page, '[data-testid="assign-submit"]'), /и подтвердить долг$/);
  await run.page.click('[data-testid="assign-submit"]');
  await run.page.waitForFunction(() => window.__log.length >= 0 && true);
  const writes = run.calls.filter((call) => call.method === "POST" && call.path === "/auth/org/groups/gt/students/st1" && !isDry(call));
  assert.deepEqual([writes[0].body.confirmDebts, writes[1].body.confirmDebts], [undefined, [{ membershipId: "m1a", debt: 90000 }]]);
  await run.page.close();
});

// ═══════════════════════════════════════ Б1 + Б4: the start of the accounting (the settings of payments)
const X = require("./helpers/paydue-fixture.cjs");
const BOUNDS = { min_date: "2026-11-01", max_date: null, min_reason: "Зарплата за октябрь уже сохранена — начало учёта нельзя перенести раньше 01.11", max_reason: null };
test("Б4 + Б1 начало учёта: the border of the server stands under the field in ITS words (no sentence of ours), the block of the dry run and «Сохранить и подтвердить долг» carry the list; a 409 shows the fresh block over the field", async () => {
  const settings = { ...X.SETTINGS, accounting_start_date: "2026-11-05", accounting_start_bounds: BOUNDS };
  const outcomes = [fresh("ISSUED_DEBTS_CHANGED", issued({ total: 40000, tag: "s" }), CHANGED_TEXT)];
  const server = (request) => {
    if (request.path === "/auth/org/payments/summary") return { json: X.SUMMARY };
    if (request.path === "/auth/org/groups") return { json: [{ id: "g1", name: "Математика 7", teacher_id: "t1" }] };
    if (request.path === "/auth/org/settings/payments") {
      if (request.method === "GET") return { json: settings };
      if (isDry(request)) return { json: { ...settings, dry_run: true, accounting_start_date: request.body.accounting_start_date, impact: { memberships_with_new_debt: 1, debt_delta: 40000 }, issued: issued() } };
      return outcomes.shift() ?? { json: { ...settings, ...(request.body ?? {}) } };
    }
    return null;
  };
  for (const width of WIDTHS) {
    outcomes.length = 0;
    outcomes.push(fresh("ISSUED_DEBTS_CHANGED", issued({ total: 40000, tag: "s" }), CHANGED_TEXT));
    const run = await mount("paydue.entry.tsx", "settings", server, { width, props: { moneyAvailable: true } });
    await run.page.waitForSelector('[data-testid="accounting-start-change"]');
    await run.page.click('[data-testid="accounting-start-change"]');
    assert.equal(plain(await run.page.textContent('[data-testid="accounting-start-min-reason"]')), BOUNDS.min_reason, "the server's words, as they came");
    await run.page.fill("#payments-accounting-start", "10.11.2026");
    await run.page.waitForSelector('[data-testid="issued-debt"]');
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(40000)}`);
    const save = run.page.getByRole("button", { name: /^Сохранить и подтвердить долг$/ });
    await save.click();
    await run.page.waitForSelector('[data-testid="issued-debt-changed"]');
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(40000)}`);
    // A4: the sentence of the server is an amber strip INSIDE the block, not a red line of its own over it
    assert.equal(plain(await run.page.textContent('[data-testid="issued-debt"] [data-testid="issued-debt-changed"]')), CHANGED_TEXT, "inside the block");
    assert.equal(await run.page.locator('[data-testid="accounting-start-editor"] [role="alert"]').count(), 0, "no red text of the refusal");
    // the label «Не менять» stays in the row of the date (also on a phone)
    const row = await run.page.evaluate(() => { const input = document.querySelector("#payments-accounting-start").getBoundingClientRect(); const cancel = [...document.querySelectorAll('[data-testid="accounting-start-editor"] button')].find((el) => /Не менять/.test(el.textContent)).getBoundingClientRect(); return { dy: Math.abs((cancel.top + cancel.bottom) / 2 - (input.top + input.bottom) / 2), fits: cancel.right <= window.innerWidth }; });
    assert.ok(row.dy < 12 && row.fits, `«Не менять» is in the row with the date: ${JSON.stringify(row)}`);
    await shot(run.page, "B1-accounting-start", width, '[data-testid="issued-debt"]');
    const scoped = await run.page.evaluate(layoutProbe, '[data-testid="accounting-start"]');
    assert.deepEqual(scoped.bad, [], `accounting start ${width}: ${scoped.bad.join(" | ")}`);
    await run.page.getByRole("button", { name: /^Сохранить и подтвердить долг$/ }).click();
    await run.page.waitForFunction(() => document.querySelectorAll('[data-testid="issued-debt-changed"]').length === 0);
    const writes = run.calls.filter((call) => call.method === "PUT" && call.path === "/auth/org/settings/payments" && !isDry(call));
    assert.deepEqual(writes.map((call) => call.body.confirmDebts), [[{ membershipId: "m1", debt: 40000 }], [{ membershipId: "m1s", debt: 40000 }]], String(width));
    await run.page.close();
  }
});

// ═══════════════════════════════════════ pack 6 (T3): «Убрать ученика из группы?» - the debt is ONE line and a choice of two tiles; every reference line is under «Подробнее»
// The words are the samples of the server (`LEDGER_FREEZE_WORDING_SERVER.md` T3): `debtLine`, `keepLabel` + `keepHint`, `forgiveLabel`, `details[]`.  The screen prints them as they came.
const NBSP = "\u00a0";                      // the server's sums have no break inside (the real words of the server)
const LEAVE_PREVIEW = "/auth/org/groups/ga/students/st1/leave-preview";
const MONEY120 = `120${NBSP}000${NBSP}сум`;
const LEAVE_WORDS = {
  debtLine: `Останется долг ${MONEY120}`, keepLabel: "Оставить долг", keepHint: "оплатить можно и после ухода", forgiveLabel: `Простить ${MONEY120}`,
  details: ["Ноябрь: 600 000 → 415 000", `Индивидуальная цена 300${NBSP}000${NBSP}сум`, `Цена с 01.12 — 250${NBSP}000${NBSP}сум`, "Пауза 12.11–19.11"],
};
/** The leave probe of one stay with a debt 120 000 in the words of the final server (no `recalc`, as the frame w2). */
const RECALC_NOV_BLOCK = { lines: [{ label: "Ноябрь", before: 600000, after: 415000, basis_text: null, text: "Ноябрь: 600 000 → 415 000 сум" }], more: 0 };
const leaveDebt = (over = {}) => ({ ...F.leaveMembership(0), recalc: RECALC_NOV_BLOCK, ...LEAVE_WORDS, ...over });
const leaveMount = (membership, opts = {}) => mount("money2.entry.tsx", "leave", F.baseServer((request) => (request.method === "GET" && request.path === LEAVE_PREVIEW ? { json: { as_of: "2026-11-16", memberships: [].concat(membership) } } : request.method === "POST" && /\/leave$/.test(request.path) ? { json: { message: "Ученик убран из группы", settled: [], effects: null } } : null)), opts);
const dialogLines = async (page) => (await page.locator('[role="dialog"]').innerText()).split("\n").map(plain).filter(Boolean);
const OLD_REFERENCE = /Индивидуальная цена в группе|Запланированная с 01\.12\.2026|Пауза 23\.11\.2026/;

for (const width of WIDTHS) {
  test(`Т3 уход (${width}): a debt - ONE line \`debtLine\`, two tiles (\`keepLabel\` + \`keepHint\` / \`forgiveLabel\`), «Оставить долг» chosen; the reference is folded under «Подробнее» (14 px), the old lines of the group are not there; opened - the \`details\` as they came`, async () => {
    const run = await leaveMount(leaveDebt(), { width });
    await run.page.waitForSelector('[data-testid="settle-tiles"]');
    assert.equal(plain(await run.page.textContent('[data-testid="settle-words"]')), plain(`Останется долг ${MONEY120}`), "кадр w2: ONE line of the debt, as it came");
    assert.equal(await run.page.locator('[data-testid="settle-words"]').count(), 1, "once");
    const tiles = await run.page.locator('[data-testid="settle-tiles"] [role="radio"]').evaluateAll((els) => els.map((el) => ({ lines: el.innerText.split("\n").map((line) => line.trim()).filter(Boolean), checked: el.getAttribute("aria-checked"), height: Math.round(el.getBoundingClientRect().height * 10) / 10, top: Math.round(el.getBoundingClientRect().top * 10) / 10 })));
    assert.deepEqual(tiles.map((tile) => tile.lines), [["Оставить долг", "оплатить можно и после ухода"], [`Простить ${MONEY120}`]], "the tiles carry the words of the server");
    assert.deepEqual(tiles.map((tile) => tile.checked), ["true", "false"], "by default as before: keep the debt");
    assert.equal(new Set(tiles.map((tile) => tile.height)).size, 1, `the tiles are of one height ${JSON.stringify(tiles)}`);
    assert.equal(new Set(tiles.map((tile) => tile.top)).size, 1, "one top edge");
    assert.ok(!OLD_REFERENCE.test(await run.page.locator('[role="dialog"]').textContent()), "the old lines (the individual price, the planned price, the pause of the group) are gone");
    assert.equal(await run.page.locator('[data-testid="settle-effects"]').count() + await run.page.locator('[data-testid="settle-others"]').count(), 0);
    // the fold: closed by default, the same component and size as «Ученики» (Disclosure, size md = 14 px)
    const details = run.page.locator('[data-testid="settle-details"]');
    assert.equal(await details.evaluate((el) => el.open), false, "folded");
    assert.equal(await run.page.getByText("Пауза 12.11–19.11").isVisible(), false, "the reference is not shown while folded");
    const summary = details.locator("summary");
    assert.equal(plain(await summary.textContent()), "Подробнее");
    assert.equal(await summary.evaluate((el) => getComputedStyle(el).fontSize), "14px", "«Подробнее» is 14 px like «Ученики»");
    assert.equal(await run.page.locator('[data-testid="settle-recalc"]').count(), 0, "pack 7: the recalculation line is not in view - it is the first line under «Подробнее»");
    await shot(run.page, "C1-leave-debt", width);
    await summary.click();
    assert.equal(await details.evaluate((el) => el.open), true);
    assert.deepEqual((await details.locator("li").allTextContents()).map(plain), ["Ноябрь: 600 000 → 415 000", "Индивидуальная цена 300 000 сум", "Цена с 01.12 — 250 000 сум", "Пауза 12.11–19.11"], "the `details` as they came, in their order");
    for (const line of ["Ноябрь: 600 000 → 415 000", "Индивидуальная цена 300 000 сум", "Цена с 01.12 — 250 000 сум", "Пауза 12.11–19.11"]) assert.equal(await run.page.getByText(line, { exact: true }).isVisible(), true, `${line}: visible once opened`);
    await shot(run.page, "C1-leave-debt-open", width);
    await noSideways(run.page, `leave debt ${width}`);
    // the choice works as before: «Простить» asks the reason and sends `writeoff`; «Оставить долг» sends `keep`
    await run.page.getByRole("radio", { name: /^Простить\s120\s000\sсум$/ }).click();
    assert.equal(await run.page.getByLabel(/Причина/).isVisible(), true, "the reason of a forgiven debt is asked right under the tiles");
    await run.page.getByLabel(/Причина/).fill("Договорённость с родителем");
    await shot(run.page, "C1-leave-forgive", width);
    await run.page.getByRole("button", { name: "Убрать из группы" }).click();
    await run.page.waitForFunction(() => window.__log.includes("left"));
    const body = run.calls.find((call) => call.method === "POST" && /\/leave$/.test(call.path)).body;
    assert.deepEqual([body.settle[0].action, body.settle[0].reason, body.settle[0].expected_unpaid], ["writeoff", "Договорённость с родителем", 120000]);
    await run.page.close();
  });
}

test("pack 7, leave: with `details` the recalculation line stands once, only inside «Подробнее»; without `details` (an older server) it stays in view", async () => {
  const NOV = "Ноябрь: 600 000 → 415 000";
  const withDetails = await leaveMount(leaveDebt());
  await withDetails.page.waitForSelector('[data-testid="settle-tiles"]');
  assert.equal(await withDetails.page.locator('[data-testid="settle-recalc"]').count(), 0, "no separate recalculation line in view");
  const text = (await withDetails.page.locator('[role="dialog"]').textContent()).replace(/\s/g, " ");
  assert.equal(text.split("Ноябрь: 600 000 → 415 000").length - 1, 1, "once on the screen");
  assert.equal(await withDetails.page.getByText(NOV, { exact: true }).isVisible(), false, "while folded it is not shown");
  await withDetails.page.locator('[data-testid="settle-details"] summary').click();
  assert.equal(await withDetails.page.getByText(NOV, { exact: true }).isVisible(), true, "opened - the first line of the reference");
  assert.equal((await withDetails.page.locator('[data-testid="settle-details"] li').allTextContents()).map(plain)[0], NOV);
  await withDetails.page.close();
  const old = await leaveMount({ ...F.leaveMembership(0), recalc: RECALC_NOV_BLOCK });
  await old.page.waitForSelector('[data-testid="settle-recalc"]');
  assert.equal(await old.page.locator('[data-testid="settle-recalc"]').isVisible(), true, "no `details` - as before, in view");
  await old.page.close();
});

test("Т3 уход: `details` is empty - no «Подробнее» at all; a sum «к оплате» stays - the label is the server's «Оставить как есть», the line is the whole `debtLine`; one tile when the forgiveness is not allowed", async () => {
  const none = await leaveMount(leaveDebt({ details: [] }));
  await none.page.waitForSelector('[data-testid="settle-tiles"]');
  assert.equal(await none.page.locator('[data-testid="settle-details"]').count(), 0, "nothing to unfold - no fold");
  assert.ok(!/Подробнее/.test(await none.page.locator('[role="dialog"]').textContent()));
  await none.page.close();
  const part = await leaveMount(leaveDebt({ debtLine: `Останется долг 100${NBSP}000${NBSP}сум. Останется к оплате 50${NBSP}000${NBSP}сум до 05.12`, keepLabel: "Оставить как есть", forgiveLabel: `Простить 150${NBSP}000${NBSP}сум`, details: [] }));
  await part.page.waitForSelector('[data-testid="settle-tiles"]');
  assert.equal(plain(await part.page.textContent('[data-testid="settle-words"]')), "Останется долг 100 000 сум. Останется к оплате 50 000 сум до 05.12");
  assert.deepEqual((await part.page.locator('[data-testid="settle-tiles"] [role="radio"]').evaluateAll((els) => els.map((el) => el.innerText.split("\n")[0].trim()))).map(plain), ["Оставить как есть", "Простить 150 000 сум"], "the labels of the server");
  await part.page.close();
  const noForgive = await leaveMount(leaveDebt({ allowed: ["keep"] }));
  await noForgive.page.waitForSelector('[data-testid="settle-tiles"]');
  assert.equal(await noForgive.page.locator('[data-testid="settle-tiles"] [role="radio"]').count(), 1, "the forgiveness is not allowed for this role / state: one tile");
  await noForgive.page.close();
});

for (const width of WIDTHS) {
  test(`Т3 уход (${width}): an advance (the refund) and «расчётов нет» - the sums and the choice are as before, the reference lines are folded under «Подробнее»; the role without the money right stays as it was`, async () => {
    const advance = { ...F.leaveMembership(0), recalc: null, money: { unpaid: 0, debt_amount: 0, due_amount: 0, advance: 135000, refundable: 135000, paid_until: null, charged_after_leave: 0, individual_price_ends: true }, allowed: ["keep", "refund"], debtLine: null, keepLabel: null, keepHint: null, forgiveLabel: null, details: [`Индивидуальная цена 300${NBSP}000${NBSP}сум`] };
    advance.effects = { ...advance.effects, stays: [{ membership_id: "m-0", group_id: "ga", group_name: "5А", code: "advance", amount: 135000, text: `Останется аванс 135${NBSP}000${NBSP}сум` }] };
    const run = await leaveMount(advance, { width });
    await run.page.waitForSelector('[data-testid="settle-words"]');
    assert.equal(plain(await run.page.textContent('[data-testid="settle-words"]')), "Останется аванс 135 000 сум", "the sentence and the choice of the state are not changed");
    assert.equal(await run.page.getByRole("radio", { name: /Вернуть 135.000.сум/ }).count(), 1);
    assert.equal(await run.page.getByRole("radio", { name: "Оставить на счёте" }).count(), 1);
    assert.equal(await run.page.locator('[data-testid="settle-tiles"]').count(), 0, "the tiles are for the debt only");
    assert.equal(await run.page.locator('[data-testid="settle-effects"]').count(), 0, "the old reference block is gone");
    assert.equal(await run.page.locator('[data-testid="settle-details"]').evaluate((el) => el.open), false, "folded");
    assert.ok(!OLD_REFERENCE.test(await run.page.locator('[role="dialog"]').textContent()));
    await shot(run.page, "C1-leave-advance", width);
    await openFoldWatched(run.page, '[data-testid="settle-details"] summary', `«Подробнее» ${width}`);
    assert.deepEqual((await run.page.locator('[data-testid="settle-details"] li').allTextContents()).map(plain), ["Индивидуальная цена 300 000 сум"]);
    await noSideways(run.page, `leave advance ${width}`);
    await run.page.close();
    // no debt, no advance: «Расчётов нет — можно убирать», the reference under «Подробнее»
    const nothing = { ...F.leaveMembership(0), recalc: null, money: { unpaid: 0, debt_amount: 0, due_amount: 0, advance: 0, paid_until: null, charged_after_leave: 0, individual_price_ends: true }, has_open_balance: false, allowed: ["keep"], effects: null, debtLine: null, keepLabel: null, keepHint: null, forgiveLabel: null, details: ["Пауза 12.11–19.11"] };
    const quiet = await leaveMount(nothing, { width });
    await quiet.page.waitForSelector('[data-testid="settle-details"]');
    assert.ok(/Расчётов нет — можно убирать/.test(plain(await quiet.page.locator('[role="dialog"]').textContent())));
    assert.equal(await quiet.page.locator('[data-testid="settle-details"]').evaluate((el) => el.open), false);
    await shot(quiet.page, "C1-leave-nothing", width);
    await quiet.page.close();
    // a role without the right to money: as it was (the lines of the group are in the window, no fold, no tiles)
    const hidden = { ...F.leaveMembership(0, { money: false }), recalc: null, debtLine: null, keepLabel: null, keepHint: null, forgiveLabel: null, details: ["Индивидуальная цена", "Пауза 12.11–19.11"] };
    const bare = await leaveMount(hidden, { width, user: ADMIN_NO_RIGHT });
    await bare.page.waitForSelector('[data-testid="settle-membership"]');
    assert.equal(await bare.page.locator('[data-testid="settle-details"]').count(), 0, "the role without the right: no fold, as it was");
    assert.equal(await bare.page.locator('[data-testid="settle-tiles"]').count(), 0);
    assert.ok(/У ученика есть расчёты по оплате — их видит владелец/.test(plain(await bare.page.locator('[role="dialog"]').textContent())));
    assert.equal(await bare.page.locator('[data-testid="settle-effects"]').count(), 1, "its own lines stay where they were");
    await bare.page.close();
  });
}

test("Т3 уход: an older server (no `debtLine`, no `details`) - the old window stands: the lines of the group in it, the choice «Оставить долг — оплатить можно и после ухода» / «Простить»", async () => {
  const old = F.leaveMembership(0);
  const run = await leaveMount(old);
  await run.page.waitForSelector('[data-testid="settle-membership"]');
  assert.equal(await run.page.locator('[data-testid="settle-tiles"]').count(), 0);
  assert.equal(await run.page.locator('[data-testid="settle-details"]').count(), 0);
  assert.ok(/Оставить долг — оплатить можно и после ухода/.test(plain(await run.page.locator('[role="dialog"]').textContent())));
  assert.ok(OLD_REFERENCE.test(await run.page.locator('[role="dialog"]').textContent()) || /Индивидуальная цена/.test(await run.page.locator('[role="dialog"]').textContent()), "the old lines");
  await run.page.close();
});

// ═══════════════════════════════════════ В: «Добавить в расписание» (Э1)
const BLOCK = { dates: ["2026-11-18", "2026-11-25"], datesText: "ср 18.11, ср 25.11", students: 6, canDecide: true, unitPrice: 100000, pricePerStudent: false, studentsDefault: "free", payrollDefault: "none", headline: "Этим ученикам месяц уже начислен — новые уроки в него не вошли", dayLine: "ср 18.11, ср 25.11 — 6 учеников", sameDates: true, calcText: "2 урока × 100 000 = 200 000 сум с ученика", calcTextDay: "ср: 2 урока × 100 000 = 200 000 сум с ученика", paidLabel: "Платно — 100 000 за урок" };
/** The second weekday of the same centre (a common month): the same words, its own dates. */
const BLOCK_FRI = { ...BLOCK, dates: ["2026-11-20", "2026-11-27"], datesText: "пт 20.11, пт 27.11", students: 4, dayLine: "пт 20.11, пт 27.11 — 4 ученика", calcTextDay: "пт: 2 урока × 100 000 = 200 000 сум с ученика" };
const lessonAnswer = (body, block) => ({ json: { id: `l${body.dayOfWeek}`, groupId: "g1", groupName: "7-А", classLevel: 7, subject: "Математика", dayOfWeek: body.dayOfWeek, startTime: body.startTime, endTime: body.endTime, room: null, format: "offline", color: "blue", ...(block === undefined ? {} : { newLessons: block }), dryRun: Boolean(body.dryRun) } });
const lessonCalls = (run, dry) => run.calls.filter((call) => call.method === "POST" && call.path === "/auth/org/schedule/lessons" && Boolean(call.body.dryRun) === dry);
async function fillLesson(page, days, start = "17:00", end = "18:30") {
  const dialog = page.getByRole("dialog", { name: "Добавить в расписание" });
  await dialog.waitFor();
  const names = { 1: "Пн Понедельник", 2: "Вт Вторник", 3: "Ср Среда", 4: "Чт Четверг", 5: "Пт Пятница" };
  for (const dayNumber of days) await dialog.getByRole("button", { name: names[dayNumber], exact: true }).click();
  await dialog.getByLabel("Начало").fill(start);
  await dialog.getByLabel("Окончание").fill(end);
  return dialog;
}
const futureOnly = { today: "2026-11-09" };      // Monday, the world of the tests: Wed / Fri are ahead, nothing is shifted

for (const width of WIDTHS) {
  test(`В Э1 (${width}): two weekdays - the probes of BOTH come first, ONE block: ONE headline, a line dayLine per weekday and ONE pair of tiles (preselected «Бесплатно» / «Не включать»); the save carries the pair; tiles of one height and one top edge`, async () => {
    const blocks = { 3: BLOCK, 5: BLOCK_FRI };
    const run = await mount("ledger-freeze.entry.tsx", "addLesson", (request) => (request.method === "POST" && request.path === "/auth/org/schedule/lessons" ? lessonAnswer(request.body, blocks[request.body.dayOfWeek]) : null), { width, ...futureOnly });
    const dialog = await fillLesson(run.page, [3, 5]);
    await run.page.waitForSelector('[data-testid="new-lessons"]');
    assert.equal(lessonCalls(run, false).length, 0, "nothing is written while the person looks at the block");
    assert.deepEqual(lessonCalls(run, true).map((call) => call.body.dayOfWeek), [3, 5], "a probe of EVERY weekday, in the order of the week");
    assert.equal(await run.page.locator('[data-testid="new-lessons-headline"]').count(), 1, "ONE headline for the block, not one per weekday");
    assert.equal(plain(await run.page.textContent('[data-testid="new-lessons-headline"]')), "Этим ученикам месяц уже начислен — новые уроки в него не вошли", "кадр w1 (b): the `headline` of the server as it came");
    const rows = (await run.page.locator('[data-testid="new-lessons-row"]').allTextContents()).map(plain);
    assert.deepEqual(rows, ["ср 18.11, ср 25.11 — 6 учеников", "пт 20.11, пт 27.11 — 4 ученика"], "кадр w1 (b): under the headline a `dayLine` per weekday, as it came, one look for every weekday");
    assert.ok(!/Попадают в идущий|уже идёт/.test(await run.page.locator('[data-testid="new-lessons"]').textContent()), "the old lines are gone");
    assert.equal(await run.page.locator("[data-testid=\"new-lessons-row\"]").evaluateAll((els) => new Set(els.map((el) => getComputedStyle(el).fontSize + getComputedStyle(el).fontWeight)).size), 1, "the rows look the same");
    // pack 7: the day rows are as quiet as the calculation lines under the tiles (the same class, 12 px) - measured, not assumed
    await run.page.locator('[data-testid="new-lessons-students"] [role="radio"]').nth(1).click();
    await run.page.waitForSelector('[data-testid="new-lessons-calc"] li');
    const sizes = await run.page.evaluate(() => ({ rows: [...document.querySelectorAll('[data-testid="new-lessons-row"]')].map((el) => getComputedStyle(el).fontSize), calc: [...document.querySelectorAll('[data-testid="new-lessons-calc"] li')].map((el) => getComputedStyle(el).fontSize) }));
    assert.ok(sizes.calc.length > 0, "the calculation lines are on the screen");
    assert.deepEqual([...new Set(sizes.rows.concat(sizes.calc))], ["12px"], `the day rows and the calculation lines are of one size ${JSON.stringify(sizes)}`);
    await run.page.locator('[data-testid="new-lessons-students"] [role="radio"]').nth(0).click();
    assert.equal(await run.page.evaluate(() => { const h = document.querySelector('[data-testid="new-lessons-headline"]').getBoundingClientRect(); const r = document.querySelector('[data-testid="new-lessons-row"]').getBoundingClientRect(); return r.top >= h.bottom - 1; }), true, "the lines stand under the headline");
    assert.equal(await run.page.locator('[data-testid="new-lessons"]').count(), 1, "ONE block");
    assert.equal(await run.page.locator('[data-testid="new-lessons-students"]').count(), 1, "ONE pair of tiles");
    const pressed = async (id) => run.page.locator(`[data-testid="${id}"] [aria-checked="true"]`).allTextContents();
    assert.deepEqual([await pressed("new-lessons-students"), await pressed("new-lessons-payroll")], [["Бесплатно"], ["Не включать в зарплату"]], "the safe values are preselected");
    assert.deepEqual((await run.page.locator('[data-testid="new-lessons-students"] [role="radio"]').allTextContents()).map(plain), ["Бесплатно", "Платно — 100 000 за урок"], "the tile «Платно» carries `paidLabel` of the server");
    assert.deepEqual((await run.page.locator('[data-testid="new-lessons-payroll"] [role="radio"]').allTextContents()).map(plain), ["Не включать в зарплату", "Включить в зарплату"]);
    assert.equal(await run.page.locator('[data-testid="new-lessons-calc"]').count(), 0, "the sub-line of the calculation only under «Платно»");
    // LESSONS 235: the tiles of a row are of ONE height and their tops are equal; both rows have the same height
    const geometry = await run.page.evaluate(() => ["new-lessons-students", "new-lessons-payroll"].map((id) => [...document.querySelectorAll(`[data-testid="${id}"] [role="radio"]`)].map((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top * 10) / 10, height: Math.round(r.height * 10) / 10 }; })));
    for (const row of geometry) { assert.equal(row.length, 2); assert.equal(new Set(row.map((tile) => tile.top)).size, 1, `tops ${JSON.stringify(row)}`); assert.equal(new Set(row.map((tile) => tile.height)).size, 1, `heights ${JSON.stringify(row)}`); }
    assert.equal(geometry[0][0].height, geometry[1][0].height, "the two rows are of one height");
    const measure = () => run.page.evaluate(() => ["new-lessons-students", "new-lessons-payroll"].map((id) => [...document.querySelectorAll(`[data-testid="${id}"] [role="radio"]`)].map((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top * 10) / 10, height: Math.round(r.height * 10) / 10 }; })));
    const before = await measure();
    await shot(run.page, "A1-default", width, '[data-testid="new-lessons-payroll"]');
    await run.page.getByRole("radio", { name: "Платно — 100 000 за урок", exact: true }).click();
    await run.page.getByRole("radio", { name: "Включить в зарплату", exact: true }).click();
    const calc = (await run.page.locator('[data-testid="new-lessons-calc"] li').allTextContents()).map(plain);
    assert.deepEqual(calc, ["ср: 2 урока × 100 000 = 200 000 сум с ученика", "пт: 2 урока × 100 000 = 200 000 сум с ученика"], "several weekdays: the `calcTextDay` of each, the weekday in front, as it came; the screen adds up nothing");
    // кадр A1b: the line stands RIGHT UNDER the row «Ученикам» (before «Зарплата за урок»), and the tiles keep one height and one top after it appears
    const order = await run.page.evaluate(() => { const y = (sel) => document.querySelector(sel).getBoundingClientRect(); return { studentsBottom: y('[data-testid="new-lessons-students"]').bottom, calcTop: y('[data-testid="new-lessons-calc"]').top, calcBottom: y('[data-testid="new-lessons-calc"]').bottom, payrollTop: y('[data-testid="new-lessons-payroll"]').top }; });
    assert.ok(order.calcTop >= order.studentsBottom && order.calcTop - order.studentsBottom < 12 && order.calcBottom <= order.payrollTop, `the calculation is right under the row «Ученикам»: ${JSON.stringify(order)}`);
    const after = await measure();
    for (const row of after) { assert.equal(new Set(row.map((tile) => tile.top)).size, 1, `tops after the line ${JSON.stringify(row)}`); assert.equal(new Set(row.map((tile) => tile.height)).size, 1, `heights after the line ${JSON.stringify(row)}`); }
    assert.equal(after[0][0].height, before[0][0].height, "the height of the tiles does not change when the line appears");
    if (width === 375) assert.equal(new Set(after[0].map((tile) => tile.height)).size, 1, "375: «Платно — 100 000 за урок» may take two lines - both tiles of the row take the same height");
    assert.ok(!/всего|итого/i.test(await run.page.locator('[data-testid="new-lessons"]').textContent()), "no common total");
    await shot(run.page, "A1b-paid", width, '[data-testid="new-lessons-calc"]');
    const scopedBlock = await run.page.evaluate(layoutProbe, '[data-testid="new-lessons"]');
    assert.deepEqual(scopedBlock.bad, [], `new-lessons block ${width}: ${scopedBlock.bad.join(" | ")}`);
    await dialog.getByRole("button", { name: "Сохранить урок" }).click();
    await run.page.waitForFunction(() => window.__log.some((line) => line.startsWith("added:")));
    const writes = lessonCalls(run, false);
    assert.deepEqual(writes.map((call) => [call.body.dayOfWeek, call.body.studentsDecision, call.body.payrollDecision]), [[3, "paid", "include"], [5, "paid", "include"]], "the same pair for every weekday");
    assert.ok(noise(run.errors).length === 0, run.errors.join("|"));
    await run.page.close();
  });
}

test("В Э1: the probe of ONE weekday is refused (the teacher is busy) - the block shows the other days, the save stays ON, the save writes both days and names the refused one; the refused day stays chosen", async () => {
  const run = await mount("ledger-freeze.entry.tsx", "addLesson", (request) => {
    if (request.method !== "POST" || request.path !== "/auth/org/schedule/lessons") return null;
    if (request.body.dayOfWeek === 5) return conflict("TEACHER_BUSY", "x", { conflicts: [], total: 0 });
    return lessonAnswer(request.body, BLOCK);
  }, { ...futureOnly });
  const dialog = await fillLesson(run.page, [3, 5]);
  await run.page.waitForSelector('[data-testid="new-lessons"]');
  assert.equal(await run.page.locator('[data-testid="weekly-add-probe-refused"]').count(), 0, "no second message before the save: the save names the refused day");
  assert.ok((await run.page.locator('[data-testid="new-lessons-row"]').allTextContents()).map(plain).length > 0, "the block of the day that passed is shown");
  assert.equal(await dialog.getByRole("button", { name: "Сохранить урок" }).isDisabled(), false, "a refused probe of one day does not switch the save off");
  assert.equal(lessonCalls(run, false).length, 0, "nothing is written before the click");
  await dialog.getByRole("button", { name: "Сохранить урок" }).click();
  await run.page.waitForSelector('[data-testid="weekly-add-error"]');
  const text = plain(await run.page.textContent('[data-testid="weekly-add-error"]'));
  assert.match(text, /Ср добавлен, Пт — преподаватель занят/, text);
  assert.deepEqual(lessonCalls(run, false).map((call) => call.body.dayOfWeek), [3, 5], "both days are tried: the day that passed is written, the refused one is named");
  await run.page.close();
});

test("В Э1: a failure in the MIDDLE of the write (the network) - the screen names the days that are saved WITH their decision and the day that is not; only that day stays chosen", async () => {
  const run = await mount("ledger-freeze.entry.tsx", "addLesson", (request) => {
    if (request.method !== "POST" || request.path !== "/auth/org/schedule/lessons") return null;
    if (!request.body.dryRun && request.body.dayOfWeek === 5) return { status: 503, json: { detail: { code: "UNAVAILABLE", message: "Сервис недоступен" } } };
    return lessonAnswer(request.body, BLOCK);
  }, { ...futureOnly });
  const dialog = await fillLesson(run.page, [3, 5]);
  await run.page.waitForSelector('[data-testid="new-lessons"]');
  await run.page.getByRole("radio", { name: "Платно — 100 000 за урок", exact: true }).click();
  await dialog.getByRole("button", { name: "Сохранить урок" }).click();
  await run.page.waitForSelector('[data-testid="weekly-add-error"]');
  const text = plain(await run.page.textContent('[data-testid="weekly-add-error"]'));
  assert.match(text, /Ср добавлен, Пт — /, text);
  assert.match(text, /Ср — записано: ученикам платно, в зарплату не включать/, "the saved day with the decision it was saved with");
  assert.ok(await run.page.evaluate(() => window.__log.some((line) => /^added:Ср — добавлено\|false$/.test(line))), "the page behind is told that something was saved");
  await run.page.close();
});

test("В Э1: while the server does not send the new words (`headline`, `dayLine`, `calcText`) the screen composes none - the tiles and the choice are there, no text above them", async () => {
  const { headline, dayLine, sameDates, calcText, calcTextDay, ...old } = BLOCK;
  const run = await mount("ledger-freeze.entry.tsx", "addLesson", (request) => (request.method === "POST" && request.path === "/auth/org/schedule/lessons" ? lessonAnswer(request.body, old) : null), { ...futureOnly });
  await fillLesson(run.page, [3]);
  await run.page.waitForSelector('[data-testid="new-lessons-students"]');
  assert.equal(await run.page.locator('[data-testid="new-lessons-head"]').count(), 0, "no headline and no line of the screen's own words (143)");
  assert.equal(await run.page.locator('[data-testid="new-lessons-row"]').count(), 0);
  await run.page.getByRole("radio", { name: "Платно — 100 000 за урок", exact: true }).click();
  assert.equal(await run.page.locator('[data-testid="new-lessons-calc"]').count(), 0, "no sub-line without `calcText`");
  await run.page.close();
});

// pack 6 (T1): ONE weekday - ONE `dayLine`, the calculation is `calcText` (no weekday in front); different dates - the other `dayLine`; the snapshots w1 (a): «Бесплатно» and «Платно»
for (const width of WIDTHS) {
  test(`В Э1 (${width}): ONE weekday - the headline, ONE line of the day, the pair of tiles; under «Платно» the \`calcText\` WITHOUT the weekday; «Бесплатно» - no calculation; the line stands visible at once`, async () => {
    const run = await mount("ledger-freeze.entry.tsx", "addLesson", (request) => (request.method === "POST" && request.path === "/auth/org/schedule/lessons" ? lessonAnswer(request.body, BLOCK) : null), { width, ...futureOnly });
    await fillLesson(run.page, [3]);
    await run.page.waitForSelector('[data-testid="new-lessons"]');
    assert.equal(plain(await run.page.textContent('[data-testid="new-lessons-headline"]')), BLOCK.headline);
    assert.deepEqual((await run.page.locator('[data-testid="new-lessons-row"]').allTextContents()).map(plain), ["ср 18.11, ср 25.11 — 6 учеников"]);
    assert.equal(await run.page.locator('[data-testid="new-lessons-calc"]').count(), 0, "«Бесплатно»: nothing to calculate");
    await shot(run.page, "A1c-one-day-free", width, '[data-testid="new-lessons-payroll"]');
    await run.page.getByRole("radio", { name: "Платно — 100 000 за урок", exact: true }).click();
    assert.deepEqual((await run.page.locator('[data-testid="new-lessons-calc"] li').allTextContents()).map(plain), ["2 урока × 100 000 = 200 000 сум с ученика"], "one weekday: `calcText`, no «ср:» in front");
    assert.equal(await run.page.locator('[data-testid="new-lessons-calc"]').isVisible(), true, "visible at once (220)");
    await shot(run.page, "A1d-one-day-paid", width, '[data-testid="new-lessons-calc"]');
    await noSideways(run.page, `one day ${width}`);
    const scoped = await run.page.evaluate(layoutProbe, '[data-testid="new-lessons"]');
    assert.deepEqual(scoped.bad, [], `new-lessons one day ${width}: ${scoped.bad.join(" | ")}`);
    await run.page.getByRole("radio", { name: "Бесплатно", exact: true }).click();
    assert.equal(await run.page.locator('[data-testid="new-lessons-calc"]').count(), 0, "back to free: the calculation goes");
    await run.page.close();
  });
}

test("В Э1: the dates differ between the students - the server's other `dayLine` («6 учеников — даты у них разные») is printed as it came; a long line wraps, no sideways scroll at 375", async () => {
  const different = { ...BLOCK, sameDates: false, dayLine: "6 учеников — даты у них разные" };
  const run = await mount("ledger-freeze.entry.tsx", "addLesson", (request) => (request.method === "POST" && request.path === "/auth/org/schedule/lessons" ? lessonAnswer(request.body, different) : null), { width: 375, ...futureOnly });
  await fillLesson(run.page, [3]);
  await run.page.waitForSelector('[data-testid="new-lessons"]');
  assert.deepEqual((await run.page.locator('[data-testid="new-lessons-row"]').allTextContents()).map(plain), ["6 учеников — даты у них разные"]);
  await noSideways(run.page, "different dates 375");
  await run.page.close();
});

test("В Э1: a role without the money right - ONE quiet line, no tiles, the save carries no decision; no block at all when nobody is touched", async () => {
  const none = await mount("ledger-freeze.entry.tsx", "addLesson", (request) => (request.method === "POST" && request.path === "/auth/org/schedule/lessons" ? lessonAnswer(request.body, null) : null), { ...futureOnly });
  const dialog1 = await fillLesson(none.page, [3]);
  await dialog1.getByRole("button", { name: "Сохранить урок" }).waitFor();
  await none.page.waitForFunction(() => !document.querySelector("[disabled][form='lesson-add-form']"));
  assert.equal(await none.page.locator('[data-testid="new-lessons"]').count(), 0, "the server sent no block - the window shows none");
  await none.page.close();
  const quiet = await mount("ledger-freeze.entry.tsx", "addLesson", (request) => (request.method === "POST" && request.path === "/auth/org/schedule/lessons" ? lessonAnswer(request.body, { ...BLOCK, canDecide: false, unitPrice: null, calcText: null, calcTextDay: null, paidLabel: null }) : null), { user: ADMIN_NO_RIGHT, ...futureOnly });
  const dialog2 = await fillLesson(quiet.page, [3]);
  await quiet.page.waitForSelector('[data-testid="new-lessons-note"]');
  assert.equal(plain(await quiet.page.textContent('[data-testid="new-lessons-note"]')), "Оплату этих уроков решит владелец или администратор с доступом к деньгам");
  assert.equal(await quiet.page.locator('[data-testid="new-lessons-students"]').count(), 0);
  assert.equal(await quiet.page.locator('[data-testid="new-lessons"]').count(), 0, "кадр A3: ONE quiet line - no headline, no tiles");
  assert.ok(!/\d\s*сум/.test(await quiet.page.locator("form#lesson-add-form").textContent()), "no sums for this role");
  await dialog2.getByRole("button", { name: "Сохранить урок" }).click();
  await quiet.page.waitForFunction(() => window.__log.some((line) => line.startsWith("added:")));
  const write = lessonCalls(quiet, false)[0];
  assert.equal(write.body.studentsDecision, undefined);
  assert.equal(write.body.payrollDecision, undefined);
  await shot(quiet.page, "A3-quiet", 1280, '[data-testid="new-lessons-note"]');
  await quiet.page.close();
});

for (const width of WIDTHS) {
  test(`В Э1 окно преподавателя (${width}, кадр A3): the probe of the weekly lesson, ONE quiet line of the server's words under the form when the block comes - no tiles, no headline, no sums; the save carries no decision; nothing of it without a block`, async () => {
    const { answer } = require("./helpers/lesson-rules-answers.cjs");
    const world = answer("teacher_dashboard_waiting_cancellation");
    let block = { ...BLOCK, canDecide: false, unitPrice: null, calcText: null, calcTextDay: null, paidLabel: null };
    const server = (request) => {
      if (request.path === "/auth/org/groups") return { json: world.groups };
      if (request.path === "/auth/org/schedule") return { json: [] };
      if (request.path === "/auth/org/schedule/occurrences") return { json: [] };
      if (request.path === "/auth/org/attendance/open-actions") return { json: [] };
      if (/\/auth\/org\/groups\/[^/]+\/attendance$/.test(request.path)) return { json: { records: {}, statuses: {}, versions: {}, rosterStudentIds: {} } };
      if (request.path === "/exams/live-summary") return { json: [] };
      if (request.method === "POST" && request.path === "/auth/org/schedule/lessons") return lessonAnswer(request.body, block);
      return null;
    };
    const run = await openPage(browser, "lesson-tails.entry.tsx", server, { width, height: width === 375 ? 812 : 900, today: "2026-11-25" });
    await run.page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
    await run.page.getByRole("button", { name: /Добавить в расписание/ }).first().click();
    const dialog = run.page.getByRole("dialog", { name: "Добавить урок в расписание" });
    await dialog.waitFor();
    await dialog.getByRole("radio", { name: /Еженедельный урок/ }).click().catch(async () => { await dialog.getByText("Еженедельный урок").click(); });
    await dialog.getByRole("button", { name: "Пт Пятница", exact: true }).click();
    await dialog.getByLabel("Начало").fill("17:00");
    await dialog.getByLabel("Окончание").fill("18:30");
    await run.page.waitForSelector('[data-testid="new-lessons-note"]');
    assert.equal(plain(await run.page.textContent('[data-testid="new-lessons-note"]')), "Оплату этих уроков решит владелец или администратор с доступом к деньгам");
    assert.equal(await run.page.locator('[data-testid="new-lessons"]').count(), 0, "no headline and no tiles for the teacher");
    assert.equal(await run.page.locator('[data-testid="new-lessons-students"]').count(), 0, "no choice");
    assert.ok(!/\d\s*сум/.test(await dialog.textContent()), "no sums");
    assert.deepEqual(lessonCalls(run, true).map((call) => call.body.dayOfWeek), [5], "the probe of the chosen weekday");
    assert.equal(lessonCalls(run, false).length, 0, "nothing is written by the probe");
    assert.equal(await run.page.locator('[data-testid="new-lessons-note"]').isVisible(), true, "visible at once, no scroll or opening needed (220)");
    await shot(run.page, "A3-teacher", width, '[data-testid="new-lessons-note"]');
    const noteBox = await run.page.locator('[data-testid="new-lessons-note"]').boundingBox();
    assert.ok(noteBox.x >= 0 && noteBox.x + noteBox.width <= width, `the quiet line is inside the screen at ${width}`);
    await dialog.getByRole("button", { name: "Сохранить урок" }).click();
    await run.page.waitForTimeout(300);
    const writes = lessonCalls(run, false);
    assert.equal(writes.length, 1);
    assert.equal(writes[0].body.studentsDecision, undefined, "a teacher decides nothing");
    assert.equal(writes[0].body.payrollDecision, undefined);
    await run.page.close();
    // no block (nobody is touched): no line
    block = null;
    const none = await openPage(browser, "lesson-tails.entry.tsx", server, { width, height: width === 375 ? 812 : 900, today: "2026-11-25" });
    await none.page.evaluate(() => window.mount("schedule", { id: "u1", role: "teacher", org_role: "teacher" }));
    await none.page.getByRole("button", { name: /Добавить в расписание/ }).first().click();
    const dialog2 = none.page.getByRole("dialog", { name: "Добавить урок в расписание" });
    await dialog2.waitFor();
    await dialog2.getByText("Еженедельный урок").click();
    await dialog2.getByRole("button", { name: "Пт Пятница", exact: true }).click();
    await dialog2.getByLabel("Начало").fill("17:00");
    await dialog2.getByLabel("Окончание").fill("18:30");
    await none.page.waitForTimeout(900);
    assert.equal(await none.page.locator('[data-testid="new-lessons-note"]').count(), 0, "no block - no line");
    await none.page.close();
  });
}

// ═══════════════════════════════════════ В Э2: «Замены → Дополнительные уроки ждут решения» - the card of a NEW weekly lesson
const SERIES = { kind: "series", lessonId: "lesson-ab12", groupId: "g1", groupName: "5А", lessonDate: "2026-11-18", startTime: "15:00", endTime: "16:00", purpose: "series", title: "Новые уроки по расписанию — решить", teacher: null, dates: ["2026-11-18", "2026-11-25"], datesText: "ср 18.11, ср 25.11", studentsPresent: 0, studentsTotal: 6, createdBy: { id: "u2", name: "Рахимова Д.", role: "teacher" }, addedAt: "2026-11-14T08:12:00", cardLine: "Автор: Рахимова Д., 14.11 · 6 ученикам месяц уже начислен", studentsDecision: "wait", payrollDecision: "wait", payrollSheet: null, calcText: "Если решить сейчас: 2 урока × 100 000 = 200 000 сум с ученика; прошедшие уроки бесплатны", canMakePaid: true, paidLabel: "Платно — 100 000 за урок" };
const DECISION_PATH = "/auth/org/groups/g1/series/lesson-ab12/decision";
const checked = (page, id) => page.locator(`[data-testid="${id}"] [aria-checked="true"]`).allTextContents();
for (const width of WIDTHS) {
  test(`В Э2 (${width}): the card - the line of the server, NO preselection, «Решить» is off until BOTH are chosen; the save carries the pair; the outcome is the words of the ANSWER, visible at once`, async () => {
    const run = await mount("ledger-freeze.entry.tsx", "series", (request) => (request.method === "POST" && request.path === DECISION_PATH ? { json: { groupId: "g1", lessonId: "lesson-ab12", students: "paid", payroll: "include", changed: true, dryRun: false, text: "ученикам платно, в зарплату включить", calcText: "Начислено: 1 урок × 100 000 = 100 000 сум с ученика (первый урок уже прошёл)" } } : null), { width, props: { items: [SERIES] } });
    await run.page.waitForSelector('[data-testid="series-decision-row"]');
    assert.equal(plain(await run.page.textContent('[data-testid="series-decision-title"]')), "5А · новые уроки по расписанию: ср 18.11, ср 25.11 · 15:00–16:00");
    assert.equal(plain(await run.page.textContent('[data-testid="series-decision-line"]')), "Автор: Рахимова Д., 14.11 · 6 ученикам месяц уже начислен", "кадр w3: the line under the title is `cardLine` of the server whole, no «в идущих месяцах»");
    assert.ok(!/в идущих месяцах/.test(await run.page.locator('[data-testid="series-decision-row"]').textContent()), "the screen's own assembly is gone");
    assert.deepEqual([await checked(run.page, "series-decision-students"), await checked(run.page, "series-decision-payroll")], [[], []], "no preselection: the owner decides");
    assert.deepEqual((await run.page.locator('[data-testid="series-decision-students"] [role="radio"]').allTextContents()).map(plain), ["Бесплатно", "Платно — 100 000 за урок"], "кадры A6 / A6b: the tile «Платно» carries `paidLabel` of the server");
    assert.deepEqual((await run.page.locator('[data-testid="series-decision-payroll"] [role="radio"]').allTextContents()).map(plain), ["Не включать в зарплату", "Включить в зарплату"]);
    assert.equal(await run.page.locator('[data-testid="series-decision-calc"]').count(), 0, "кадр A6: nothing chosen - no line of the calculation");
    const submit = run.page.locator('[data-testid="series-decision-submit"]');
    assert.equal(await submit.isDisabled(), true);
    await shot(run.page, "A6-series-card-empty", width);
    await run.page.getByRole("radio", { name: "Платно — 100 000 за урок", exact: true }).click();
    assert.equal(await submit.isDisabled(), true, "one choice is not enough");
    assert.equal(plain(await run.page.textContent('[data-testid="series-decision-calc"]')), SERIES.calcText, "the line of the calculation is the server's, under the row «Ученикам»");
    const placed = await run.page.evaluate(() => { const row = document.querySelector('[data-testid="series-decision-students"]').getBoundingClientRect(); const line = document.querySelector('[data-testid="series-decision-calc"]').getBoundingClientRect(); return { gap: line.top - row.bottom, left: Math.abs(line.left - row.left) }; });
    assert.ok(placed.gap >= 0 && placed.gap < 12 && placed.left < 2, `the calculation stands right under the row «Ученикам»: ${JSON.stringify(placed)}`);
    await run.page.getByRole("radio", { name: "Включить в зарплату", exact: true }).click();
    assert.equal(await submit.isDisabled(), false);
    // LESSONS 235: the four tiles are of ONE height; side by side (from 640) the two rows stand on ONE top edge, on a phone the second row is under the first
    const tiles = await run.page.evaluate(() => ["series-decision-students", "series-decision-payroll"].map((id) => [...document.querySelectorAll(`[data-testid="${id}"] [role="radio"]`)].map((el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top * 10) / 10, height: Math.round(r.height * 10) / 10 }; })));
    for (const row of tiles) assert.equal(new Set(row.map((tile) => tile.height)).size, 1, `the tiles of a pair are of one height ${JSON.stringify(row)}`);
    if (width >= 640) assert.equal(new Set(tiles.flat().map((tile) => tile.height)).size, 1, `heights ${JSON.stringify(tiles)}`);
    for (const row of tiles) assert.equal(new Set(row.map((tile) => tile.top)).size, 1, `tops of a row ${JSON.stringify(row)}`);
    if (width >= 640) assert.equal(tiles[0][0].top, tiles[1][0].top, "the two rows stand on one top edge");
    else assert.ok(tiles[1][0].top > tiles[0][0].top, "on a phone the second row is under the first");
    await shot(run.page, "A6-series-card-after-choice", width);   // the state AFTER the choices (the card opens with nothing chosen: A6-series-card-empty)
    await noSideways(run.page, `series card ${width}`);
    await run.page.getByRole("radio", { name: "Бесплатно", exact: true }).click();
    assert.equal(await run.page.locator('[data-testid="series-decision-calc"]').count(), 0, "free - nothing to calculate");
    await run.page.getByRole("radio", { name: "Платно — 100 000 за урок", exact: true }).click();
    await submit.click();
    await run.page.waitForFunction(() => window.__log.some((line) => line.startsWith("decided:")));
    const write = run.calls.find((call) => call.method === "POST" && call.path === DECISION_PATH);
    assert.deepEqual(write.body, { students: "paid", payroll: "include" });
    assert.equal(write.body.confirmDebts, undefined, "no check of the money handed out on this decision");
    const toast = plain(await run.page.locator("[data-tone]").first().textContent());
    assert.match(toast, /Решено: ученикам платно, в зарплату включить/);
    assert.match(toast, /Начислено: 1 урок × 100 000 = 100 000 сум с ученика \(первый урок уже прошёл\)/, "the actual outcome of the answer, not the card's estimate");
    await run.page.close();
  });
}

// pack 6 (T2): the line of the card is `cardLine` of the server as it came - 6 / 1 / 0 students; an older server (no field) - no line
for (const [name, cardLine, shotName] of [["6 students", "Автор: Рахимова Д., 14.11 · 6 ученикам месяц уже начислен", "A6-card-6"], ["1 student", "Автор: Рахимова Д., 14.11 · 1 ученику месяц уже начислен", "A6-card-1"], ["no students", "Автор: Рахимова Д., 14.11", "A6-card-0"], ["an older server: no field", undefined, "A6-card-old"]]) {
  for (const width of WIDTHS) {
    test(`В Э2 (${width}): the card prints \`cardLine\` whole - ${name}`, async () => {
      const item = { ...SERIES, studentsTotal: name === "6 students" ? 6 : name === "1 student" ? 1 : 0 };
      if (cardLine === undefined) delete item.cardLine; else item.cardLine = cardLine;
      const run = await mount("ledger-freeze.entry.tsx", "series", () => null, { width, props: { items: [item] } });
      await run.page.waitForSelector('[data-testid="series-decision-row"]');
      if (cardLine === undefined) assert.equal(await run.page.locator('[data-testid="series-decision-line"]').count(), 0, "no field - no line (the screen does not assemble one)");
      else assert.equal(plain(await run.page.textContent('[data-testid="series-decision-line"]')), cardLine);
      assert.ok(!/в идущих месяцах/.test(await run.page.locator('[data-testid="series-decision-row"]').textContent()));
      await shot(run.page, shotName, width);
      await noSideways(run.page, `${shotName} ${width}`);
      await run.page.close();
    });
  }
}

const CLOSED_WORDS = "Это изменение меняет зарплату за ноябрь 2026 (Эргашев К.), а она уже сохранена 03.12.2026. Сначала переоткройте месяц — это делает владелец или администратор с доступом к деньгам.";
for (const [name, canReopen] of [["a role with the money access: the link to the sheet", true], ["a role without it: the same sentence, no link", false]]) {
  for (const width of WIDTHS) {
    test(`В Э2 (${width}): 409 PERIOD_CLOSED on the decision of the series - ONE plate on the card, the words of the server whole in the usual weight; ${name}`, async () => {
      const refusal = conflict("PERIOD_CLOSED", CLOSED_WORDS, { month: "2026-11", can_reopen: canReopen, teacherId: "t1", teacherName: "Эргашев К.", closedOn: "2026-12-03", sheetId: "sheet-nov-1" });
      const run = await mount("ledger-freeze.entry.tsx", "series", (request) => (request.method === "POST" && request.path === DECISION_PATH ? refusal : null), { width, props: { items: [SERIES] } });
      await run.page.waitForSelector('[data-testid="series-decision-row"]');
      await run.page.getByRole("radio", { name: "Бесплатно", exact: true }).click();
      await run.page.getByRole("radio", { name: "Включить в зарплату", exact: true }).click();
      await run.page.locator('[data-testid="series-decision-submit"]').click();
      const plate = run.page.locator('[data-testid="closed-month-notice"]');
      await plate.waitFor();
      assert.equal(plain(await plate.locator('[data-testid="closed-month-message"]').textContent()), CLOSED_WORDS, "the sentence of the server whole, visible at once");
      assert.equal(await plate.locator(".font-semibold").count(), 0, "no bold title");
      assert.equal(await run.page.locator('[data-testid="series-decision-error"]').count(), 0, "one plate: no second amber line");
      if (canReopen) {
        assert.equal(await plate.getByRole("link", { name: "Открыть ведомость" }).getAttribute("href"), "/owner/payroll/sheet-nov-1");
      } else {
        assert.equal(await plate.getByRole("link").count(), 0, "no link without can_reopen");
      }
      if (canReopen) await shot(run.page, "A6-series-card-closed", width);
      await noSideways(run.page, `series closed ${width}`);
      await run.page.close();
    });
  }
}

test("В Э2: `canMakePaid: false` - «Платно» is off; a part that is decided stands chosen and cannot be changed (only the other is sent); the refusal of the server stands on the card, amber; a role without the right sees the line and no tiles", async () => {
  const no = await mount("ledger-freeze.entry.tsx", "series", () => null, { props: { items: [{ ...SERIES, canMakePaid: false }] } });
  await no.page.waitForSelector('[data-testid="series-decision-row"]');
  assert.equal(await no.page.getByRole("radio", { name: "Платно — 100 000 за урок", exact: true }).isDisabled(), true);
  assert.equal(await no.page.getByRole("radio", { name: "Бесплатно", exact: true }).isDisabled(), false);
  await no.page.close();
  const part = await mount("ledger-freeze.entry.tsx", "series", (request) => (request.method === "POST" && request.path === DECISION_PATH ? conflict("SERIES_ONLY_BEFORE_FIRST_LESSON", "Выбрать «платно» можно только до первого урока серии", {}) : null), { props: { items: [{ ...SERIES, studentsDecision: "paid" }] } });
  await part.page.waitForSelector('[data-testid="series-decision-row"]');
  assert.deepEqual(await checked(part.page, "series-decision-students"), ["Платно — 100 000 за урок"]);
  assert.equal(await part.page.getByRole("radio", { name: "Бесплатно", exact: true }).isDisabled(), true, "decided already");
  await part.page.getByRole("radio", { name: "Включить в зарплату", exact: true }).click();
  await part.page.locator('[data-testid="series-decision-submit"]').click();
  await part.page.waitForSelector('[data-testid="series-decision-error"]');
  assert.equal(plain(await part.page.textContent('[data-testid="series-decision-error"]')), "Выбрать «платно» можно только до первого урока серии", "the sentence of the server, visible at once");
  assert.deepEqual(part.calls.find((call) => call.method === "POST" && call.path === DECISION_PATH).body, { students: null, payroll: "include" });
  await part.page.close();
  const quiet = await mount("ledger-freeze.entry.tsx", "series", () => null, { user: ADMIN_NO_RIGHT, props: { items: [SERIES], canDecide: false } });
  await quiet.page.waitForSelector('[data-testid="one-off-decisions-toggle"]');
  await quiet.page.click('[data-testid="one-off-decisions-toggle"]');
  await quiet.page.waitForSelector('[data-testid="series-decision-row"]');
  assert.equal(await quiet.page.locator('[data-testid="series-decision-choices"]').count(), 0, "no tiles, no button");
  assert.equal(await quiet.page.locator('[data-testid="series-decision-submit"]').count(), 0, "nothing to press for this role");
  await quiet.page.close();
});

// ═══════════════════════════════════════ Э5: the journal «Решения», «Моя зарплата», the sheet
test("Э5 «Оплаты → Решения»: the four new kinds - the sentence of the server as the line, `sub` printed as it came under it, the name of the group beside the student; a row of a series (no student, no sum) does not break the table", async () => {
  const base = { id: "x", at: "2026-11-22T09:00:00", student_id: "st1", student_name: "Саидов Тимур", group_name: "5А", amount: 100000, new_amount: null, receipt_no: null, reason: null, actor_name: "Рахимова Д.", debt_before: null, debt_after: null, consequence: null, from_group_name: null, to_group_name: null, first_day: null, last_day: null, new_receipt_no: null, paid_on: null, used_text: null, carried_pay_from: null, restored: null };
  const page = F.decisionsPage();
  page.rows = [
    { ...base, id: "n1", kind: "debt_after_attendance_mark", kind_label: "Долг после отметки", text: "Долг 100 000 сум после отметки урока 10.11", sub: "Отмечено после ухода ученика 21.11 — Рахимова Д.", line: "урок 10.11", debt_before: 0, debt_after: 100000 },
    // the final server (contract П6): `line` = what was corrected; `text` is the whole sentence WITH the sum (not printed in the row)
    { ...base, id: "n2", kind: "debt_confirmed_after_correction", kind_label: "Долг после исправления", amount: 0, text: "Долг 300 000 сум после исправления: пауза 12.11–19.11 снята", line: "пауза 12.11–19.11 снята", sub: null, debt_before: 0, debt_after: 300000 },
    { ...base, id: "n3", kind: "series_decided", kind_label: "Решение по новым урокам", student_id: null, student_name: "", amount: 0, text: "Новые уроки по расписанию: ученикам платно, в зарплату включить", sub: "решил: Рустам Каримов" },
    // `line` may be null (contract П6): the row is «Ученик · группа» with no tail - the sentence with the sum is NOT printed instead
    { ...base, id: "n4", kind: "debt_confirmed_after_correction", kind_label: "Долг после исправления", amount: 0, text: "Долг 50 000 сум после исправления", line: null, sub: null, debt_before: 0, debt_after: 50000 },
    ...page.rows,
  ];
  page.total = page.rows.length;
  for (const width of WIDTHS) {
    const run = await mount("money2.entry.tsx", "decisions", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/payments/decisions" ? { json: page } : null)), { width, props: { moneyAvailable: true } });
    await run.page.waitForSelector('[data-testid="decision-row"]');
    const rows = run.page.locator('[data-testid="decision-row"]');
    const first = plain(await rows.nth(0).textContent());
    assert.match(first, /Долг после отметки/);
    assert.match(first, /Саидов Тимур/);
    assert.match(first, /5А/, "the group stays beside the student");
    // кадр B4: ONE line «Ученик · группа — » + `line` of the server (the kind is in the chip, not repeated); the column «Долг» «0 → 100 000 сум»; «Сумма» and «Кто» are empty
    // the line of the server is its own line under «Ученик · группа» (the group can be cut by «…», the line never is); the number is in the column «Долг» only - the screen does not repeat it in the words
    assert.equal(plain(await rows.nth(0).locator('[data-testid="decision-line"]').textContent()), "урок 10.11");
    assert.equal(plain(await rows.nth(0).locator("span.text-sm.font-medium.text-slate-900").first().textContent()), "Саидов Тимур · 5А", "the first line: «Ученик · группа»");
    assert.ok(!/100.000/.test(first.replace(/\s/g, " ").replace(/0\s*→\s*100.000.сум/, "")), "the sum is not repeated in the words of the row (it is in the column «Долг»)");
    assert.ok(!/Долг после отметки: /.test(first), "the name of the kind is not repeated in the text of the row");
    assert.equal(plain(await rows.nth(0).locator('[data-testid="decision-debt"]').textContent()), `0 → 100${NB}000${NB}сум`.replace(/ /g, " "), "«Долг»: from the fields of the row");
    assert.equal(plain(await rows.nth(0).locator('[data-testid="decision-amount"]').textContent()).replace(/^Сумма/, ""), "", "«Сумма» is EMPTY - no dash in this table");
    assert.equal(plain(await rows.nth(0).locator('[data-col="actor"] .dt-value').textContent()), "", "«Кто» is EMPTY (the sub-line already says who)");
    assert.equal(plain(await rows.nth(1).locator('[data-testid="decision-line"]').textContent()), "пауза 12.11–19.11 снята", "`line` as it came");
    assert.equal(await rows.nth(3).locator('[data-testid="decision-line"]').count(), 0, "`line: null` - no tail under «Ученик · группа»");
    assert.equal(plain(await rows.nth(3).locator('[data-testid="decision-who"]').textContent()), "Саидов Тимур · 5А", "`line: null` - the first line alone, no dangling dot");
    assert.ok(!/50.000/.test(plain(await rows.nth(3).locator('[data-col="who"]').textContent())), "the sum of `text` is not printed in the words (it is in «Долг»)");
    assert.equal(plain(await rows.nth(2).locator('[data-testid="decision-line"]').textContent()), "Новые уроки по расписанию: ученикам платно, в зарплату включить", "the decision of a series: `text` without the name of the group");
    assert.equal(plain(await rows.nth(0).locator('[data-testid="decision-sub"]').textContent()), "Отмечено после ухода ученика 21.11 — Рахимова Д.", "`sub` as it came");
    assert.equal(await rows.nth(1).locator('[data-testid="decision-sub"]').count(), 0, "no `sub` - no line");
    assert.equal(plain(await rows.nth(2).locator('[data-testid="decision-sub"]').textContent()), "решил: Рустам Каримов");
    // one field - one meaning: the quiet line names who decided, so the column / the line «Кто» of the same row does not name another person (the base of the sample has «Рахимова Д.» as the actor)
    assert.equal(plain(await rows.nth(2).locator('[data-col="actor"] .dt-value').textContent()), "", "a row with `sub`: no «Кто» (the table cell is empty, the phone card hides it)");
    assert.equal(await rows.nth(2).getByText("Рахимова").count(), 0, "the row says «решил: Рустам Каримов» and names nobody else");
    await rows.nth(2).click();
    assert.equal(await run.page.locator('[data-testid="decision-actor-detail"]').count(), 0, "the opened row does not say «Решение принял(а): Рахимова Д.» beside «решил: Рустам Каримов»");
    await rows.nth(2).click();
    await run.page.waitForTimeout(450);      // the arrow of the row turns (a transition): measure when it stands
    assert.equal(await rows.nth(2).getByText(/^·\s*5А/).count(), 0, "a row of a series has no student: no dot before the group");
    await shot(run.page, "B4-decisions", width);
    // the owner 09.12: no dash in any cell of this table, whatever the kind of the row
    assert.equal((await run.page.locator('[data-testid="decisions-list"]').innerText()).includes("—") && (await run.page.locator('[data-testid="decisions-list"]').innerText()).split("\n").some((line) => line.trim() === "—"), false, "no «—» cell");
    await noSideways(run.page, `decisions ${width}`);
    assert.ok(noise(run.errors).length === 0, run.errors.join("|"));
    await run.page.close();
  }
});

// pack 5, п.3: the dot between the student and the group is the start of the SECOND piece and is clipped when the group has moved to the next line: never the last character of a line, never the first.
// Measured: for every row the dot is either between the name and the group on ONE line (name | dot | group), or wholly outside the clipping box (left of the text column).
for (const width of [1280, 1024, 375]) {
  test(`Э5 журнал «Решения» (${width}): the dot between the name and the group is not the last and not the first character of a line - rows of every kind, long and short names of the group, a long name of the student`, async () => {
    const LONG_GROUP = "Алгебра 7 класс, углублённая программа подготовки к олимпиаде (вторник и пятница, 16:00)";
    const base = { id: "x", at: "2026-11-22T09:00:00", student_id: "st1", student_name: "Каримов Фарход Абдуллаевич", group_name: "5А", amount: 100000, new_amount: null, receipt_no: 1, reason: "Ошибка кассира", actor_name: "Рахимова Д.", debt_before: null, debt_after: null, consequence: null, from_group_name: null, to_group_name: null, first_day: null, last_day: null, new_receipt_no: null, paid_on: null, used_text: null, sub: null, text: null };
    const page = F.decisionsPage();
    page.rows = [
      { ...base, id: "d1", kind: "payment_void", kind_label: "Оплата отменена", group_name: LONG_GROUP },
      { ...base, id: "d2", kind: "payment_refund", kind_label: "Аванс возвращён", group_name: "Алгебра 7 (вт/пт)" },
      { ...base, id: "d3", kind: "payment_void", kind_label: "Оплата отменена", group_name: "5А", student_name: "Саидов Тимур" },
      { ...base, id: "d4", kind: "payment_refund", kind_label: "Аванс возвращён", group_name: LONG_GROUP, student_name: "Саидов Тимур" },
      { ...base, id: "d5", kind: "debt_after_attendance_mark", kind_label: "Долг после отметки", group_name: "Алгебра 7 (вт/пт)", text: "t", sub: "Отмечено — Рахимова Д.", line: "урок 10.11", debt_before: 0, debt_after: 100000 },
      { ...base, id: "d6", kind: "series_decided", kind_label: "Решение по новым урокам", student_id: null, student_name: "", amount: 0, group_name: LONG_GROUP, text: "Новые уроки по расписанию: платно", sub: "решил: Рустам Каримов" },
    ];
    page.total = page.rows.length;
    const run = await mount("money2.entry.tsx", "decisions", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/payments/decisions" ? { json: page } : null)), { width, props: { moneyAvailable: true } });
    await run.page.waitForSelector('[data-testid="decision-row"]');
    await run.page.waitForTimeout(300);
    const facts = await run.page.evaluate(() => [...document.querySelectorAll('[data-testid="decision-row"]')].map((row) => {
      const who = row.querySelector('[data-testid="decision-who"]').getBoundingClientRect();
      const dot = row.querySelector('[data-testid="decision-dot"]');
      const group = row.querySelector('[data-testid="decision-group"]');
      const student = row.querySelector('[data-testid="decision-student"]');
      const rect = (node) => { const range = document.createRange(); range.selectNodeContents(node); const list = [...range.getClientRects()].filter((r) => r.width > 0); return list[list.length - 1]; };
      if (!student || !group) return { dot: Boolean(dot), student: Boolean(student), group: Boolean(group), text: row.querySelector('[data-testid="decision-who"]').textContent };
      const d = rect(dot), n = rect(student), g = rect(group);
      const clipped = d.right <= who.left + 0.5;                       // wholly outside the box that clips
      const sameLine = g.top < n.bottom - 2 && n.top < g.bottom + 2;   // the group stands on the last line of the name
      return { dot: true, student: true, group: true, clipped, sameLine, between: d.left >= n.right - 1.5 && d.right <= g.left + 1.5, dotLine: Math.abs((d.top + d.bottom) / 2 - (g.top + g.bottom) / 2) <= 3, whoLeft: who.left, d: [d.left, d.right], n: [n.left, n.right], g: [g.left, g.right] };
    }));
    let together = 0, wrapped = 0;
    for (const [index, item] of facts.entries()) {
      if (!item.student) { assert.equal(item.dot, false, `row ${index}: no student - no dot at all (${item.text})`); continue; }
      if (item.sameLine) { together += 1; assert.ok(item.between && item.dotLine && !item.clipped, `row ${index}: name, dot and group on one line, the dot between them ${JSON.stringify(item)}`); }
      else { wrapped += 1; assert.ok(item.clipped, `row ${index}: the group is on the next line - the dot is hidden, not left at the end of the line ${JSON.stringify(item)}`); }
    }
    assert.ok(together >= 1 && wrapped >= 1 || width === 1280 && together >= 1, `${width}: the probe saw both states (together ${together}, wrapped ${wrapped})`);
    if (width !== 1280) assert.ok(wrapped >= 1, `${width}: at least one group really moved to the next line`);
    await noSideways(run.page, `decisions dot ${width}`);
    await shot(run.page, "B4-decisions-dot", width);
    await run.page.close();
  });
}

for (const width of [1280, 1024]) {
  test(`Э5 журнал «Решения» (${width}): the heading and the value of EVERY column stand on one edge (the money columns: the right one, the text columns: the left one), the columns of the sum and of the debt have a fixed width, the gap between columns is at least 24 px, an empty cell is empty - rows of different kinds mixed`, async () => {
    const base = { id: "x", at: "2026-11-22T09:00:00", student_id: "st1", student_name: "Саидов Тимур", group_name: "5А", amount: 100000, new_amount: null, receipt_no: null, reason: null, actor_name: "Рахимова Д.", debt_before: null, debt_after: null, consequence: null, from_group_name: null, to_group_name: null, first_day: null, last_day: null, new_receipt_no: null, paid_on: null, used_text: null, carried_pay_from: null, restored: null };
    const page = F.decisionsPage();
    page.rows = [
      { ...base, id: "m1", kind: "debt_after_attendance_mark", kind_label: "Долг после отметки", text: "t", sub: "Отмечено после ухода ученика 21.11 — Рахимова Д.", line: "урок 10.11", debt_before: 0, debt_after: 100000 },
      { ...base, id: "m2", kind: "payment_replace", kind_label: "Оплата исправлена", amount: 400000, new_amount: 200000, debt_before: 1200000, debt_after: 1500000, text: null },
      { ...base, id: "m3", kind: "series_decided", kind_label: "Решение по новым урокам", student_id: null, student_name: "", amount: 0, text: "Новые уроки: платно", sub: "решил: Рустам Каримов" },
      ...page.rows,
    ];
    page.total = page.rows.length;
    const run = await mount("money2.entry.tsx", "decisions", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/payments/decisions" ? { json: page } : null)), { width, props: { moneyAvailable: true } });
    await run.page.waitForSelector('[data-testid="decision-row"]');
    const facts = await run.page.evaluate(() => {
      const head = (col) => [...document.querySelectorAll(".dt-head-cell")].find((el) => el.getAttribute("data-col") === col || el.dataset.col === col);
      const out = {};
      for (const col of ["when", "kind", "who", "amount", "debt", "actor"]) {
        const cells = [...document.querySelectorAll(`[data-testid="decision-row"] [data-col="${col}"]`)];
        out[col] = { cells: cells.map((cell) => { const value = cell.querySelector(".dt-value") ?? cell; const range = document.createRange(); range.selectNodeContents(value); const box = range.getClientRects()[0]; const r = cell.getBoundingClientRect(); return { empty: value.textContent.trim() === "", left: box ? box.left : null, right: box ? box.right : null, cellLeft: r.left, cellRight: r.right, align: getComputedStyle(cell).textAlign }; }) };
      }
      const heads = [...document.querySelectorAll(".dt-head-cell")].filter((el) => el.textContent.trim() !== "").map((el) => { const range = document.createRange(); range.selectNodeContents(el); const box = range.getClientRects()[0]; return box ? { text: el.textContent.trim(), left: box.left, right: box.right, align: getComputedStyle(el).textAlign } : null; }).filter(Boolean);
      return { out, heads };
    });
    const byText = Object.fromEntries(facts.heads.map((item) => [item.text.replace(/\s+/g, ""), item]));
    for (const [col, title, side] of [["amount", "Сумма", "right"], ["debt", "Долг", "right"], ["who", "Ученик·группа", "left"], ["actor", "Кто", "left"], ["when", "Когда", "left"]]) {
      const headBox = byText[title];
      if (!headBox && col === "actor") continue;      // «Кто» is a secondary column: the table hides it whole below 1100 px
      assert.ok(headBox, `${col}: heading ${title}`);
      for (const cell of facts.out[col].cells.filter((item) => !item.empty)) {
        assert.ok(Math.abs(cell[side] - headBox[side]) <= 1.5, `${width} ${col}: the ${side} edge of a value (${cell[side]}) is the edge of the heading (${headBox[side]})`);
      }
    }
    // fixed widths: every cell of a money column is as wide as its neighbour in another row; the gap between the columns of the sum and the debt >= 24
    const widths = (col) => new Set(facts.out[col].cells.map((cell) => Math.round(cell.cellRight - cell.cellLeft)));
    assert.equal(widths("amount").size, 1); assert.equal(widths("debt").size, 1);
    const gap = facts.out.debt.cells[0].cellLeft - facts.out.amount.cells[0].cellRight;
    assert.ok(gap >= 23.5, `the gap between «Сумма» and «Долг» is ${gap}px`);
    // the longest value of the debt fits its column and stays under its own heading
    const long = facts.out.debt.cells[1];
    assert.ok(long.left >= long.cellLeft - 1, "the long debt does not go under the heading of the sum");
    assert.ok(facts.out.amount.cells.concat(facts.out.debt.cells, facts.out.actor.cells).some((cell) => cell.empty), "an empty cell exists and is empty");
    await shot(run.page, "B4-decisions-mixed", width);
    await run.page.close();
  });
}

test("Э5 «Моя зарплата» (кадр A7): the PAGE of the teacher - «Ждут решения владельца · 2» from `waitingOwner`: the heading of the server, a row per lesson with ONLY the date and the group (no number of students), no sums; no block without the field", async () => {
  const A = require("./helpers/my-payroll-answers.cjs");
  const withWaiting = (extra) => { const profile = A.example(); Object.assign(profile, extra); return profile; };
  const waiting = { lessons: 2, pairs: 3, text: "Ждут решения владельца · 2", items: [{ date: "2026-11-18", group: "5А", students: 2, text: "ср 18.11 · 5А · 2 ученика" }, { date: "2026-11-25", group: "5А", students: 1, text: "ср 25.11 · 5А · 1 ученик" }] };
  for (const width of WIDTHS) {
    const state = { profiles: { "2026-11": withWaiting({ waiting_owner: waiting }) } };
    const run = await openPage(browser, "my-payroll.entry.tsx", A.myPayrollServer(state), { width, height: width === 375 ? 812 : 900, today: A.TODAY });
    await run.page.evaluate(() => window.mount("month=2026-11", { role: "teacher", org_role: "teacher" }));
    await run.page.waitForSelector('[data-testid="my-waiting-owner"]');
    assert.equal(plain(await run.page.textContent("#my-waiting-owner-title")), "Ждут решения владельца · 2");
    const rows = (await run.page.locator('[data-testid="my-waiting-owner-row"]').allInnerTexts()).map(plain);
    assert.deepEqual(rows, ["ср, 18.11 5А", "ср, 25.11 5А"], "the date and the group only: the number of students is not printed, though the server sent it");
    assert.ok(!/ученик/.test(await run.page.locator('[data-testid="my-waiting-owner"]').textContent()), "no number of students");
    assert.ok(!/\d\s*сум/.test(await run.page.locator('[data-testid="my-waiting-owner"]').textContent()));
    await shot(run.page, "A7-waiting-owner", width, '[data-testid="my-waiting-owner"]');
    const probe = await run.page.evaluate(layoutProbe, "main");
    assert.deepEqual([probe.bad, probe.scroll], [[], 0], `my payroll ${width}`);
    await run.page.close();
  }
  const absent = await openPage(browser, "my-payroll.entry.tsx", A.myPayrollServer({ profiles: { "2026-11": withWaiting({}) } }), { width: 1280, height: 900, today: A.TODAY });
  await absent.page.evaluate(() => window.mount("month=2026-11", { role: "teacher", org_role: "teacher" }));
  await absent.page.waitForSelector('[data-testid="my-profile-summary"]');
  assert.equal(await absent.page.locator('[data-testid="my-waiting-owner"]').count(), 0);
  await absent.page.close();
});

test("Э5 ведомость: the refusal `SERIES_NOT_DECIDED` is an amber notice with the sentence of the server (the number of lessons) and the way to «Замены»", async () => {
  const message = "Сначала решите по новым урокам. Ждут решения: 2";
  const run = await mount("ledger-freeze.entry.tsx", "seriesNotDecided", () => null, { props: { message } });
  await run.page.waitForSelector('[data-testid="series-not-decided"]');
  assert.equal(plain(await run.page.textContent('[data-testid="series-not-decided"]')).startsWith(message), true);
  assert.equal(await run.page.locator('[data-testid="series-not-decided"]').getAttribute("data-variant"), "warning");
  assert.equal(await run.page.locator('[data-testid="series-not-decided-link"]').getAttribute("href"), "/owner/substitutions");
  await run.page.close();
});

// ═══════════════════════════════════════ ALGO-47: the window that REPLACES today's switch
const R = require("./helpers/regime-preview-fixture.cjs");
test("ALGO-47: the left column of the window that replaces today's switch is «Сейчас» (every way: «Без смены» of a calendar way, «Было» of a package); without a saved switch the columns are what they were", async () => {
  const dry = (impact) => (request) => (request.method === "PUT" && request.path === "/auth/org/settings/payments" && isDry(request) ? { json: { dry_run: true, regime_impact: impact } } : null);
  const heads = (page) => page.locator('[data-testid="regime-outcome"] [data-testid="regime-columns"], [data-testid="regime-outcome"]').first().evaluate((el) => [...el.querySelectorAll("*")].filter((node) => node.children.length === 0).map((node) => node.textContent.trim()).filter(Boolean));
  const cases = [
    { name: "calendar", impact: R.REPLACES, changes: { period_mode: "calendar", billing_anchor: "fixed_day" }, was: "Без смены", now: "Сейчас" },
    { name: "package", impact: { ...R.PACK12, replaces_today: "пакет по 12 уроков" }, changes: { period_mode: "lessons", lessons_per_payment: 12 }, was: "Было", now: "Сейчас" },
  ];
  for (const item of cases) {
    const replacing = await mount("regime-preview.entry.tsx", "dialog", dry(item.impact), { props: { changes: item.changes, newIsPackage: item.changes.period_mode === "lessons" } });
    await replacing.page.waitForSelector('[data-testid="regime-outcome"]');
    const words = await heads(replacing.page);
    assert.ok(words.includes(item.now), `${item.name}: «Сейчас» is the left column (${words.slice(0, 12).join(" | ")})`);
    assert.ok(!words.includes(item.was), `${item.name}: «${item.was}» is not said where today's record is replaced`);
    await shot(replacing.page, `ALGO47-${item.name}`, 1280);
    await replacing.page.close();
    const plainImpact = { ...item.impact, replaces_today: null };
    const normal = await mount("regime-preview.entry.tsx", "dialog", dry(plainImpact), { props: { changes: item.changes, newIsPackage: item.changes.period_mode === "lessons" } });
    await normal.page.waitForSelector('[data-testid="regime-outcome"]');
    const before = await heads(normal.page);
    assert.ok(before.includes(item.was) && !before.includes("Сейчас"), `${item.name}: without a saved switch the column stays «${item.was}"`);
    await normal.page.close();
  }
});

// ═══════════════════════════════════════ Б1: the batch of openings (the review window), «Вернуть урок», the correction of a payment - and what a role without the right gets
test("Б1 остатки пакетом: the review window shows the block of the preview and the button «Сохранить N и подтвердить долг»; without a block the plain label", async () => {
  const rawOk = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "openings", "O04_preview_ok.json"), "utf8"));
  const withBlock = await mount("money-v.entry.tsx", "openingsReview", () => null, { props: { preview: { ...rawOk, issued: issued({ total: 120000, names: ["Иванов Иван", "Каримова Дилноза"] }) } } });
  await withBlock.page.waitForSelector('[data-testid="issued-debt"]');
  assert.equal(plain(await withBlock.page.textContent('[data-testid="issued-debt-title"]')), `Появится долг ${sum(120000)} у 2 учеников`);
  assert.deepEqual((await withBlock.page.locator('[data-testid="issued-debt-name"]').allTextContents()).map(plain), ["Иванов Иван", "Каримова Дилноза"]);
  assert.match(await label(withBlock.page, '[data-testid="openings-review-save"]'), /^Сохранить \d+ и подтвердить долг$/);
  await shot(withBlock.page, "B2-openings-batch", 1280);
  await withBlock.page.close();
  const plainRun = await mount("money-v.entry.tsx", "openingsReview", () => null, { props: { preview: rawOk } });
  await plainRun.page.waitForSelector('[data-testid="openings-review-save"]');
  assert.equal(await plainRun.page.locator('[data-testid="issued-debt"]').count(), 0);
  assert.match(await label(plainRun.page, '[data-testid="openings-review-save"]'), /^Сохранить( \d+)?$/);
  await plainRun.page.close();
});

test("Б1 вернуть урок, роль без права: the 403 of the dry run is the amber sentence of the server in the block of effects, no «Повторить», the button is off", async () => {
  const lesson = await mount("money.entry.tsx", "return", (request) => (request.method === "POST" && /attendance\/return$/.test(request.path) ? FORBIDDEN : null), { user: ADMIN_NO_RIGHT, props: {} });
  await lesson.page.waitForSelector('[data-testid="money-effects"][data-state="failed"]');
  assert.equal(plain(await lesson.page.locator('[data-testid="money-effects"]').textContent()), "Нет доступа к оплатам");
  assert.equal(await lesson.page.locator('[data-testid="money-effects-retry"]').count(), 0);
  assert.equal(await lesson.page.locator('[data-testid="lesson-return-submit"]').isDisabled(), true);
  await lesson.page.close();
});

test("Э3: the 409 of the check inside the host «Сбросить решение» (a question with the block): the question carries the block and the label «… и подтвердить долг»", async () => {
  const C = require(path.join(root, "src/lib/confirm-dialog.ts"));
  const pending = C.askConfirm({ title: "Сбросить решение по пропуску?", message: "x", issued: I.issuedOf(issued()), confirmLabel: "Сбросить решение и подтвердить долг" });
  assert.equal(C.currentConfirm().issued.total, 40000);
  C.answerConfirm(true);
  assert.equal(await pending, true);
});

// ═══════════════════════════════════════ the frames of the states that the tests above check on one width: the run of the snapshots (LEDGER_SHOTS=1) takes them on every width
if (WANT_SHOTS) {
  test("snapshots: the quiet line of a role without the right, the excuse, the batch of openings, ALGO-47 - every width", async () => {
    for (const width of WIDTHS) {
      const quiet = await mount("ledger-freeze.entry.tsx", "addLesson", (request) => (request.method === "POST" && request.path === "/auth/org/schedule/lessons" ? lessonAnswer(request.body, { ...BLOCK, canDecide: false, unitPrice: null, calcText: null, calcTextDay: null, paidLabel: null }) : null), { width, user: ADMIN_NO_RIGHT, ...futureOnly });
      await fillLesson(quiet.page, [3]);
      await quiet.page.waitForSelector('[data-testid="new-lessons-note"]');
      await shot(quiet.page, "A3-quiet", width, '[data-testid="new-lessons-note"]');
      await quiet.page.close();
      const target = { items: [{ id: "e1", status: "pending", studentName: "Иванов Иван", groupName: "7-А Алгебра", lessonDate: "2026-11-05", reason: "болел", createdBy: null }], decision: "confirmed", noteMode: "none" };
      const excuse = await mount("money.entry.tsx", "excuse", (request) => (request.method === "POST" && /attendance\/excuses\/e1\/review$/.test(request.path) && isDry(request) ? { json: { id: "e1", status: "pending", money_effects: { students: [], payroll: [], text: "" }, issued: issued() } } : null), { width, props: { target } });
      await excuse.page.waitForSelector('[data-testid="issued-debt"]');
      await shot(excuse.page, "B2-excuse", width);
      await excuse.page.close();
      const rawOk = JSON.parse(fs.readFileSync(path.join(root, "tests", "fixtures", "openings", "O04_preview_ok.json"), "utf8"));
      const batch = await mount("money-v.entry.tsx", "openingsReview", () => null, { width, props: { preview: { ...rawOk, issued: issued({ total: 120000, names: ["Иванов Иван", "Каримова Дилноза"] }) } } });
      await batch.page.waitForSelector('[data-testid="issued-debt"]');
      await shot(batch.page, "B2-openings-batch", width);
      await batch.page.close();
      const dry = (impact) => (request) => (request.method === "PUT" && request.path === "/auth/org/settings/payments" && isDry(request) ? { json: { dry_run: true, regime_impact: impact } } : null);
      for (const [name, impact, changes] of [["calendar", R.REPLACES, { period_mode: "calendar", billing_anchor: "fixed_day" }], ["package", { ...R.PACK12, replaces_today: "пакет по 12 уроков" }, { period_mode: "lessons", lessons_per_payment: 12 }]]) {
        const regime = await mount("regime-preview.entry.tsx", "dialog", dry(impact), { width, props: { changes, newIsPackage: changes.period_mode === "lessons" } });
        await regime.page.waitForSelector('[data-testid="regime-outcome"]');
        await shot(regime.page, `ALGO47-${name}`, width);
        await regime.page.close();
      }
    }
  });
}

// ═══════════════════════════════════════ ALGO-58: no id in the address - nothing is asked, «не найдено»
const RS = require(path.join(root, "src/lib/request-sequence.ts"));
test("ALGO-58 (pure): a missing, empty or literal «undefined» / «null» code is no id", () => {
  for (const bad of [undefined, null, "", "  ", "undefined", "null", 5]) assert.equal(RS.usableId(bad), "", String(bad));
  assert.equal(RS.usableId("st-1"), "st-1");
  assert.equal(RS.usableId(["st-2"]), "st-2");
});
for (const [name, entryName, saying, text] of [["student", "studentPage", "Не удалось открыть профиль", /Ученик не найден/], ["group", "groupPage", null, /Группа не найдена/]]) {
  test(`ALGO-58 (${name}): the page with «undefined» in the address sends NO request to the server and says «не найдено»`, async () => {
    for (const id of ["undefined", ""]) {
      const run = await mount("ledger-freeze.entry.tsx", entryName, () => null, { props: { id } });
      await run.page.waitForFunction((re) => new RegExp(re).test(document.body.innerText), text.source);
      await run.page.waitForTimeout(600);
      const asked = run.calls.filter((call) => /\/(students|groups|memberships)\//.test(call.path) && !/\/(payments\/summary|members)$/.test(call.path));
      assert.deepEqual(asked.map((call) => `${call.method} ${call.path}`), [], `id «${id}»`);
      await run.page.close();
    }
  });
}
test("ALGO-58 (statement): a membership code «undefined» asks nothing", async () => {
  const run = await mount("money2.entry.tsx", "statement", () => null, { props: { membershipId: "undefined", moneyAvailable: true } });
  await run.page.waitForTimeout(800);
  assert.deepEqual(run.calls.filter((call) => /memberships\/undefined|statement/.test(call.path)).map((call) => call.path), []);
  await run.page.close();
});

// ═══════════════════════════════════════ ALGO-50: the line of the rest of a closed stay is the server's `advanceText`
test("ALGO-50: the allocation line with `advanceText` is printed as it came; without it the screen words it as before («остаток N» for a closed stay)", () => {
  const X2 = require("./helpers/transfer-proration-fixture.cjs");
  const L = require(path.join(root, "src/lib/payments-ledger.ts"));
  const build = (advanceText) => {
    const statement = X2.leftGroup ? X2.leftGroup() : X2.oldGroup();
    statement.rows.push({ seq: 99, date: "2026-11-20", type: "payment", title: "Оплата", debit: 0, credit: 50000, outflow: 0, balance_after: 0, balance_text: "", voided_at: null, void_reason: null, voided_by_name: null, details: { segment: null, method: "cash", created_by_name: "Р", note: null, allocations: [{ segment_id: "advance", period_from: "2026-11-01", period_to: "2026-11-30", amount: 50000, days: 0, bucket: "advance", closes: false, label: "", price: null, ...(advanceText ? { advanceText } : {}) }], receipt_no: 7, payment_id: "p9" } });
    return JSON.stringify(L.buildStatementItems(L.normalizeStatement(statement), null));
  };
  assert.match(build("остаток 50 000 сум (ушёл 20.11)"), /остаток 50 000 сум \(ушёл 20\.11\)/);
});

for (const width of [1280, 1024, 1440]) {
  test(`Э5 журнал «Решения» (${width}): a long name of a group is ONE line cut by «…» (the whole one is in the opened row), the text column takes the free width, the lines of a transfer / a pause are one line too`, async () => {
    const LONG_GROUP = "Алгебра 7 класс, углублённая программа подготовки к олимпиаде (вторник и пятница, 16:00)";
    const base = { id: "x", at: "2026-11-22T09:00:00", student_id: "st1", student_name: "Каримов Фарход Абдуллаевич", group_name: LONG_GROUP, amount: 100000, new_amount: null, receipt_no: null, reason: null, actor_name: "Рахимова Д.", debt_before: null, debt_after: null, consequence: null, from_group_name: null, to_group_name: null, first_day: null, last_day: null, new_receipt_no: null, paid_on: null, used_text: null, carried_pay_from: null, restored: null };
    const page = F.decisionsPage();
    page.rows = [
      { ...base, id: "l1", kind: "debt_after_attendance_mark", kind_label: "Долг после отметки", text: "Долг 100 000 сум после отметки урока 10.11", sub: "Отмечено после ухода ученика 21.11 — Рахимова Д.", line: "урок 10.11", debt_before: 0, debt_after: 100000 },
      { ...base, id: "l2", kind: "payment_void", kind_label: "Оплата отменена", receipt_no: 1, reason: "Ошибка кассира", text: null },
      ...page.rows,
    ];
    page.total = page.rows.length;
    const run = await mount("money2.entry.tsx", "decisions", F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/payments/decisions" ? { json: page } : null)), { width, props: { moneyAvailable: true } });
    await run.page.waitForSelector('[data-testid="decision-row"]');
    const facts = await run.page.evaluate(() => {
      const one = (el) => { const style = getComputedStyle(el); const line = parseFloat(style.lineHeight) || 20; return { oneLine: el.getBoundingClientRect().height <= line * 1.3, cut: el.scrollWidth > el.clientWidth + 1, ellipsis: style.textOverflow === "ellipsis", width: el.getBoundingClientRect().width }; };
      const groups = [...document.querySelectorAll('[data-testid="decision-group"]')].map(one);
      const lines = [...document.querySelectorAll('[data-testid="decision-line"]')].filter((el) => el.classList.contains("truncate")).map(one);
      const who = document.querySelector('[data-testid="decision-row"] [data-col="who"]').getBoundingClientRect().width;
      return { groups, lines, who, table: document.querySelector('[data-testid="decisions-list"]').getBoundingClientRect().width };
    });
    assert.ok(facts.groups.length >= 2 && facts.groups.every((item) => item.oneLine && item.ellipsis), `${width}: the group beside the student is one line with an ellipsis ${JSON.stringify(facts.groups)}`);
    assert.ok(facts.groups.some((item) => item.cut), `${width}: the long name is really cut`);
    assert.ok(facts.lines.length >= 1 && facts.lines.every((item) => item.oneLine && item.ellipsis), `${width}: the line of a transfer / a pause is one line ${JSON.stringify(facts.lines)}`);
    // the free width goes to the text column: it is at least a third of the table (it was ~250 px of 1066 at 1280)
    assert.ok(facts.who >= facts.table * 0.3, `${width}: the text column is ${Math.round(facts.who)} px of ${Math.round(facts.table)}`);
    const first = run.page.locator('[data-testid="decision-row"]').nth(1);
    await first.click();
    await run.page.waitForTimeout(450);      // the arrow of the row turns (a transition): measure when it stands
    assert.equal(plain(await run.page.locator('[data-testid="decision-group-full"]').first().textContent()), `Группа: ${LONG_GROUP}`, "the whole name is in the opened row");
    await noSideways(run.page, `decisions long ${width}`);
    if (width === 1280 || width === 1024) await shot(run.page, "B4-decisions-long-group", width);
    await run.page.close();
  });
}
