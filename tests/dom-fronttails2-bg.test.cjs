// FRONT-TAILS-2 Б, Г: (Б) the windows of a final refusal in the sheet of a lesson - no hint «Укажите причину», ONE button «Закрыть» that closes the WHOLE sheet; (Г1) the reverse direction «Праздник» →
// «По вине центра» names the money in the words of the server (`centre_text`), waits for the probe, refuses in words; (Г2) the windows of a return say WHICH lesson; (Г3) the block «уже выдано» names the group.
// The answers are the server's OWN files (tests/fixtures/lessonRules); every test has its own `today` (LESSONS 212).
const assert = require("node:assert/strict");
const test = require("node:test");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const { setup, OWNER } = require("./helpers/money2-w2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");
const { shot } = require("./helpers/ft2-shot.cjs");
const { layoutProbe } = require("./helpers/layout-probe.cjs");
const { answer, listServer, WORLD_DAY, plain } = require("./helpers/lesson-rules-answers.cjs");

require.extensions[".ts"] = (mod, filename) => {
  mod._compile(ts.transpileModule(fs.readFileSync(filename, "utf8"), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText, filename);
};
const root = path.join(__dirname, "..");
const { issuedOf } = require(path.join(root, "src/lib/issued-debt.ts"));
const { returnLessonSubtitle } = require(path.join(root, "src/lib/lesson-return.ts"));
const { CANCELLATION_CENTRE_NEUTRAL } = require(path.join(root, "src/lib/payf.ts"));

const ctx = setup(test);
const KIND = /\/attendance\/cancellation-kind$/;
const RESTORE = /\/lessons\/restore$/;
const dry = (r) => /dry_run=true/.test(r.query) || (r.body && r.body.dryRun === true);
const CLOSED = answer("confirm_period_closed_409");
const CLOSED_DETAIL = CLOSED.detail ?? CLOSED;
const BACK = answer("c1_window_other_direction");           // holiday -> centre: the server's own dry run, with `centre_text`
const NEEDS_RIGHT = answer("restore_refused_without_right");
const NB = " ";

async function openSheet(srv, { width = 1280, user = OWNER, props = {}, today = WORLD_DAY } = {}) {
  const run = await openPage(ctx.browser, "money.entry.tsx", srv, { width, height: width === 375 ? 800 : 900, today });
  await run.page.evaluate(([who, p]) => window.mount("sheet", who, p), [user, props]);
  await run.page.waitForSelector('[role="dialog"]');
  return run;
}
const footer = async (page) => (await page.locator('[data-modal-part="footer"] button').allTextContents()).map(plain);
const logOf = (page) => page.evaluate(() => window.__log.slice());

// ── Б ─────────────────────────────────────────────────────────────────────────────────────────────────

const REFUSALS = [
  ["RECALC_ISSUED_NEEDS_MONEY_RIGHT", NEEDS_RIGHT],
  ["PERIOD_CLOSED", CLOSED_DETAIL],
];
for (const [code, refused] of REFUSALS) {
  test(`Б (${code}): «Вернуть урок» refused for good - no hint «Укажите причину», ONE button «Закрыть» that closes the whole sheet`, async () => {
    assert.equal(refused.code, code);
    const run = await openSheet((r) => (r.method === "POST" && RESTORE.test(r.path) ? { status: 409, json: { detail: refused } } : null), { props: { actions: ["restore"], kind: "centre", lesson: { date: "2026-11-30" } }, today: "2026-11-26" });
    const { page } = run;
    await page.click('[data-testid="sheet-restore"]');
    await page.waitForSelector('[data-testid="money-effects"][data-state="failed"], [data-testid="period-closed-head"]');
    await page.waitForTimeout(150);
    await shot(page, `b-${code}-restore`);
    assert.equal(await page.locator('[data-testid="reason-hint"]').count(), 0, "no hint over a window that has no field");
    assert.ok(!/Укажите причину/.test(plain(await page.textContent('[role="dialog"]'))));
    assert.equal(await page.locator("#sheet-reason").count(), 0);
    assert.deepEqual(await footer(page), ["Закрыть"]);
    await page.click('[data-modal-part="footer"] button');
    await page.waitForFunction(() => window.__log.includes("close"));
    assert.deepEqual((await logOf(page)).filter((t) => t === "close"), ["close"], "the sheet asked its host to close (the harness keeps the lesson mounted, so the menu is not a proof either way)");
    await page.close();
  });

  test(`Б (${code}): «Изменить причину» refused for good - the same: no hint, ONE button «Закрыть» that closes the sheet (375 does not scroll sideways)`, async () => {
    const run = await openSheet((r) => (r.method === "PUT" && KIND.test(r.path) && dry(r) ? { status: 409, json: { detail: refused } } : null), { width: 375, props: { actions: [], kind: "centre" }, today: "2026-11-26" });
    const { page } = run;
    await page.click('[data-testid="sheet-change-kind"]');
    await page.waitForSelector('[data-testid="money-effects"][data-state="failed"], [data-testid="period-closed-head"]');
    await page.waitForTimeout(150);
    await shot(page, `b-${code}-kind`);
    assert.equal(await page.locator('[data-testid="reason-hint"]').count(), 0);
    assert.equal(await page.locator("#sheet-reason, [data-testid=\"sheet-kind-form\"]").count(), 0, "no form");
    assert.deepEqual(await footer(page), ["Закрыть"]);
    const facts = await page.evaluate(layoutProbe, '[role="dialog"]');
    assert.deepEqual([facts.bad, facts.scroll > 0], [[], false]);
    await page.click('[data-modal-part="footer"] button');
    await page.waitForFunction(() => window.__log.includes("close"));
    await page.close();
  });
}

test("Б: a form that CAN be filled keeps the hint «Укажите причину — не менее 3 символов» (only a refusal loses it)", async () => {
  const run = await openSheet(() => null, { props: { actions: [], kind: "centre" }, today: "2026-11-26" });
  const { page } = run;
  await page.click('[data-testid="sheet-change-kind"]');
  await page.waitForSelector('[data-testid="sheet-kind-form"]');
  assert.equal(await page.locator('[data-testid="reason-hint"]').count(), 1);
  await page.close();
});

// ── Г1: «Праздник» → «По вине центра» ────────────────────────────────────────────────────────────────────

const backServer = ({ failFirst = false, refused = null } = {}) => {
  let n = 0;
  return (r) => {
    if (!(r.method === "PUT" && KIND.test(r.path))) return null;
    if (dry(r)) {
      if (refused) return { status: 409, json: { detail: refused } };
      return failFirst && ++n === 1 ? { status: 500, json: { detail: { code: "INTERNAL", message: "x" } } } : { json: BACK };
    }
    return { json: { ok: true, changed: true, cancellationKind: "centre", version: 2 } };
  };
};
const kindCalls = (calls) => calls.filter((c) => KIND.test(c.path));

test("Г1: the lesson is «Праздник»: the window asks the server (to «centre», expected «holiday») and «По вине центра» says the server's `centre_text`; the button waits for the answer", async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const server = backServer();
  const run = await openPage(ctx.browser, "money.entry.tsx", async (r) => { if (r.method === "PUT" && KIND.test(r.path) && dry(r)) await gate; return server(r); }, { today: "2026-11-26" });
  const { page, calls } = run;
  await page.evaluate(([who, p]) => window.mount("sheet", who, p), [OWNER, { actions: [], kind: "holiday" }]);
  await page.waitForSelector('[role="dialog"]');
  await page.click('[data-testid="sheet-change-kind"]');
  await page.waitForSelector('[data-testid="sheet-kind-form"]');
  await page.waitForSelector('[data-testid="cancellation-kind-students-loading"]');
  await page.fill("#sheet-reason", "Это был рабочий день");
  assert.equal(await page.locator('[data-modal-part="footer"] button').last().isDisabled(), true, "waits for the probe");
  release();
  await page.waitForSelector('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]');
  assert.equal(plain(await page.textContent('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]')), plain(BACK.centre_text), "the words of the server, not ours");
  await shot(page, "g1-reverse");
  assert.equal(await page.locator('[data-modal-part="footer"] button').last().isDisabled(), false);
  const probes = kindCalls(calls).filter(dry);
  assert.equal(probes.length, 1);
  assert.deepEqual([probes[0].body.cancellationKind, probes[0].body.expectedKind], ["centre", "holiday"]);
  await page.locator('[data-modal-part="footer"] button').last().click();
  await page.waitForFunction(() => window.__log.some((t) => t.startsWith("changed:")));
  const real = kindCalls(calls).filter((c) => !dry(c));
  assert.deepEqual([real.length, real[0].body.cancellationKind, real[0].body.expectedKind], [1, "centre", "holiday"]);
  await page.close();
});

test("Г1: the probe of the reverse direction failed: «По вине центра» says the neutral line, «Повторить» asks again and the button stays off until the answer", async () => {
  const run = await openSheet(backServer({ failFirst: true }), { props: { actions: [], kind: "holiday" }, today: "2026-11-26" });
  const { page } = run;
  await page.click('[data-testid="sheet-change-kind"]');
  await page.waitForSelector('[data-testid="money-effects-retry"]', { timeout: 15000 });
  assert.equal(plain(await page.textContent('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]')), CANCELLATION_CENTRE_NEUTRAL);
  await page.fill("#sheet-reason", "Это был рабочий день");
  assert.equal(await page.locator('[data-modal-part="footer"] button').last().isDisabled(), true);
  await page.click('[data-testid="money-effects-retry"]');
  await page.waitForFunction((text) => document.querySelector('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]')?.textContent.replace(/\s+/g, " ").trim() === text, plain(BACK.centre_text));
  assert.equal(await page.locator('[data-modal-part="footer"] button').last().isDisabled(), false);
  await page.close();
});

test("Г1: the month of the teacher is closed (PERIOD_CLOSED): the reverse direction is the refusal too - the notice, ONE button «Закрыть», no form, no hint", async () => {
  const run = await openSheet(backServer({ refused: CLOSED_DETAIL }), { props: { actions: [], kind: "holiday" }, today: "2026-11-26" });
  const { page } = run;
  await page.click('[data-testid="sheet-change-kind"]');
  await page.waitForSelector('[data-testid="period-closed-head"]');
  await shot(page, "b-closed-reverse");
  assert.equal(await page.locator('[data-testid="sheet-kind-form"], #sheet-reason, [data-testid="reason-hint"]').count(), 0);
  assert.deepEqual(await footer(page), ["Закрыть"]);
  await page.click('[data-modal-part="footer"] button');
  await page.waitForFunction(() => window.__log.includes("close"));
  await page.close();
});

test("Г1: the chosen kind is the CURRENT one («Праздник» again): nothing is asked, the window is as it was", async () => {
  const run = await openSheet(backServer(), { props: { actions: [], kind: "holiday" }, today: "2026-11-26" });
  const { page, calls } = run;
  await page.click('[data-testid="sheet-change-kind"]');
  await page.waitForFunction(() => document.querySelector('[data-testid="cancellation-kind-centre"] [data-testid="cancellation-kind-students"]'));
  await page.check('[data-testid="cancellation-kind-holiday"] input');
  await page.waitForTimeout(250);
  assert.equal(await page.locator('[data-testid="cancellation-kind-students-loading"]').count(), 0);
  assert.equal(await page.locator('[data-modal-part="footer"] button').last().isDisabled(), true, "the reason is empty");
  assert.equal(kindCalls(calls).filter(dry).length, 1, "one probe, for the first choice");
  await page.close();
});

// ── Г2: which lesson ─────────────────────────────────────────────────────────────────────────────────────

test("Г2: the sheet: both windows of a return say WHICH lesson under the title - «Вернуть урок 20 ноября?» «7-А Алгебра · 16:00–17:00» (the day is in its title), «Вернуть на отметку?» «7-А Алгебра · пт, 20 ноября · 16:00–17:00» (FIX1 7)", async () => {
  assert.equal(returnLessonSubtitle("7-А Алгебра", "2026-11-20", "16:00", "17:00"), "7-А Алгебра · пт, 20 ноября · 16:00–17:00");
  for (const [action, button, want] of [["returnHeld", "sheet-return-held", "7-А Алгебра · 16:00–17:00"], ["returnReview", "sheet-return-review", "7-А Алгебра · пт, 20 ноября · 16:00–17:00"]]) {
    const run = await openSheet((r) => (r.method === "POST" && /\/(attendance\/)?return/.test(r.path) ? { json: answer("dry_run_return_payroll") } : null), { props: { actions: [action], kind: "centre", lesson: { status: "held" } }, today: "2026-11-26" });
    const { page } = run;
    await page.click(`[data-testid="${button}"]`);
    await page.waitForFunction(() => document.querySelectorAll('[role="dialog"]').length >= 2);
    const dialog = page.locator('[role="dialog"]').last();
    await shot(page, `g2-${action}`);
    assert.ok(plain(await dialog.textContent()).includes(want), `${action}: ${plain(await dialog.textContent()).slice(0, 160)}`);
    await page.close();
  }
});

test("Г2: no time - no time in the line; no name - the day alone", () => {
  assert.equal(returnLessonSubtitle("Математика", "2026-12-08", null, null), "Математика · вт, 8 декабря");
  assert.equal(returnLessonSubtitle("", "2026-12-08", "12:47", "12:52"), "вт, 8 декабря · 12:47–12:52");
  assert.equal(returnLessonSubtitle("Математика", "2026-12-08", "12:47", "12:52"), "Математика · вт, 8 декабря · 12:47–12:52");
});

const STUDENT = { id: "st1", first_name: "Иван", last_name: "Иванов", full_name: "Иванов Иван", class_level: 7, status: "active", group_id: "g1", current_group_id: "g1", groups_count: 1 };
test("Г2: the journal: «Вернуть на отметку» of a column says «7-А Алгебра · пт, 6 ноября · 08:00–09:00»", async () => {
  const lessons = [{ id: "b", instanceKey: "2026-11-06_b", date: "2026-11-06", startTime: "08:00", endTime: "09:00", status: "cancelled" }];
  const attendance = { groupId: "g1", month: "2026-11", lessons, records: {}, statuses: { "2026-11-06_b": "cancelled" }, cancellationKinds: { "2026-11-06_b": "centre" }, cancellationReasons: {}, versions: {}, excuses: {}, corrections: {}, lessonTeachers: {}, rosterStudentIds: {} };
  const run = await openPage(ctx.browser, "money.entry.tsx", (r) => (r.method === "GET" && /\/auth\/org\/groups\/g1\/attendance$/.test(r.path) ? { json: attendance } : null), { today: "2026-11-06" });
  const { page } = run;
  await page.evaluate(([who, props]) => window.mount("journal", who, props), [OWNER, { students: [STUDENT], month: "2026-11" }]);
  await page.waitForSelector('button[aria-label^="Действия с уроком"]', { timeout: 15000 });
  await page.locator('button[aria-label^="Действия с уроком 06.11.2026"]').first().click();
  await page.click('[data-testid="menu-return-review"]');
  await page.waitForSelector("#return-review-reason");
  assert.ok(plain(await page.locator('[role="dialog"]').last().textContent()).includes("7-А Алгебра · пт, 6 ноября · 08:00–09:00"));
  await page.close();
});

test("Г2: «Замены» → История → «Вернуть урок»: the window says the group and the time of the entry; the day is in its title (FIX1 7)", async () => {
  const dryAnswer = answer("dry_run_return_payroll");
  const run = await openPage(ctx.browser, "lesson-rules.entry.tsx", listServer({ extra: (r) => (r.method === "POST" && /\/attendance\/return/.test(r.path) ? { json: dryAnswer } : null) }), { today: WORLD_DAY });
  const { page } = run;
  await page.evaluate(([who]) => window.mount("substitutions", who, { role: "owner" }), [OWNER]);
  await page.click('[role="tab"]:has-text("История")');
  await page.waitForSelector('[data-testid="audit-row"][data-kind="backdated"]');
  await page.locator('[data-testid="audit-row"][data-kind="backdated"]').filter({ hasText: /, 02\.11 ·/ }).locator('[data-testid="audit-details"]').click();
  await page.waitForSelector('[data-testid="audit-return"]');
  await page.click('[data-testid="audit-return"]');
  await page.waitForSelector("#lesson-return-reason");
  assert.ok(plain(await page.locator('[role="dialog"]').last().textContent()).includes("Математика 7 · 10:00–11:30"), plain(await page.locator('[role="dialog"]').last().textContent()).slice(0, 200));
  await page.close();
});

// ── Г3: the group of the lesson in the block «уже выдано» ────────────────────────────────────────────────

test("Г3: issuedOf - `fromGroup` only when the money went out of ANOTHER group than the debt is in; empty names are none", () => {
  const line = (over) => ({ membershipId: "m", sourceMembershipId: "m0", outflowId: "o", studentId: "s", kind: "transfer", kindText: "перевод в «Г2»", date: "2026-11-26", amount: 1000, debt: 500, name: "Ученик", ...over });
  const block = (lines) => issuedOf({ title: "t", lines, debts: [{ membershipId: "m", debt: 500 }], total: 500, students: 1, text: "t" });
  assert.equal(block([line({ groupName: "Г", debtGroupName: "Г2" })]).lines[0].fromGroup, "Г");
  assert.equal(block([line({ groupName: "Г", debtGroupName: "Г" })]).lines[0].fromGroup, "Г", "FIX1 6: two different stays with one name - the note is there (told apart by the ids, not by the names)");
  assert.equal(block([line({ sourceMembershipId: "m", groupName: "Г", debtGroupName: "Г" })]).lines[0].fromGroup, null, "the same stay: no note");
  assert.equal(block([line({ groupName: "", debtGroupName: "Г2" })]).lines[0].fromGroup, null);
  assert.equal(block([line({})]).lines[0].fromGroup, null);
  assert.equal(block([line({ groupName: "Г", debtGroupName: "" })]).lines[0].fromGroup, "Г");
});

test("Г3: the transfer between two groups says «перевод в «Г2» из «Г» 26.11»; a refund in one group stays «возврат 26.11»; the 409 block says it the same way", async () => {
  const transfer = answer("r2_9_window_transfer");
  const run = await openSheet((r) => (r.method === "PUT" && KIND.test(r.path) && dry(r) ? { json: transfer } : null), { props: { actions: [], kind: "centre" }, today: "2026-11-26" });
  const { page } = run;
  await page.click('[data-testid="sheet-change-kind"]');
  await page.waitForSelector('[data-testid="issued-debt"]');
  await shot(page, "g3-transfer-two-groups");
  assert.equal(plain(await page.textContent('[data-testid="issued-debt-kind"]')), "перевод в «Г2» из «Г» 26.11");
  await page.close();
  const refund = answer("c3_window_issued");
  const second = await openSheet((r) => (r.method === "PUT" && KIND.test(r.path) && dry(r) ? { json: refund } : null), { props: { actions: [], kind: "centre" }, today: "2026-11-26" });
  await second.page.click('[data-testid="sheet-change-kind"]');
  await second.page.waitForSelector('[data-testid="issued-debt"]');
  assert.equal(plain(await second.page.textContent('[data-testid="issued-debt-kind"]')), "возврат 26.11");
  await second.page.close();
});
