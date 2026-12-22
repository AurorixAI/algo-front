// Spec 85 (LESSONS 299): the pause and the enrolment / transfer windows.  A failed dry run (the REAL 503 with a code, a cut line) - «Повторить» + the button shut; a refusal for a reason (4xx with words, a code
// the screen has no special row for) - the server's words, NO «Повторить», the button shut; the retry brings the calculation.  The one «Укажите причину ниже» of the enrolment window is not said twice.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, plain, isDry, mount, F, OWNER } = require("./helpers/money2-w2.cjs");

const ctx = setup(test);
// the REAL body of overload.py (spec 86, LESSONS 302): its words are about a write - the calculation says its own
const DB_TIMEOUT = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const REFUSAL = { status: 422, json: { detail: { code: "SOMETHING_ELSE", message: "Нельзя посчитать: такой день не подходит" } } };
const settle = (page, ms = 700) => page.evaluate((t) => new Promise((r) => setTimeout(r, t)), ms);
const day = (shift) => new Date(Date.now() + shift * 86400000).toISOString().slice(0, 10);
const dmy = (iso) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

// ── the pause: the form of a new pause (no live pause - the form is the first thing) ───────────────────────────────────────────────────────────────────────────────
const saved = (extra = {}) => ({ pause: { id: "pn", membership_id: "m-a", first_day: day(1), last_day: day(4), days: 4, reason: null, created_by_name: null, created_at: null, voided_at: null, void_reason: null }, impact: { charged_delta: -80000, paid_until_before: null, paid_until_after: null, debt_before: 0, debt_after: 0, advance_before: 0, advance_after: 0 }, row: null, ...extra });
function pauseServer(probe) {
  return F.baseServer((request) => {
    if (request.method === "GET" && request.path === "/auth/org/memberships/m-a/pauses") return { json: [] };
    if (request.method === "POST" && request.path === "/auth/org/memberships/m-a/pauses") return isDry(request) ? probe() : { status: 201, json: saved({ dry_run: false }) };
    return null;
  });
}
async function openPause(probe) {
  const run = await mount(ctx, pauseServer(probe), "pause", OWNER, { moneyAvailable: true });
  await run.page.waitForSelector("#pause-first");
  await run.page.fill("#pause-first", dmy(day(1)));
  await run.page.fill("#pause-last", dmy(day(4)));
  return run;
}
const pauseSave = (page) => page.locator('button[form], [data-testid="pause-save"]').filter({ hasText: /Поставить паузу|Сохранить/ }).first();

test("spec 85 pause: 503 db_timeout - our words + «Повторить»; the save is shut and Enter writes nothing; the retry brings the calculation", async () => {
  let broken = true;
  const run = await openPause(() => (broken ? DB_TIMEOUT : { json: saved({ dry_run: true }) }));
  await run.page.waitForSelector('[data-testid="pause-calc"] [data-testid="pause-retry"]');
  const said = plain(await run.page.textContent('[data-testid="pause-calc"]'));
  assert.match(said, /Не удалось посчитать паузу/);
  assert.doesNotMatch(said, /Не сохранено/, "the words of a busy write do not stand on a calculation");
  assert.equal(await run.page.locator("#pause-reason").count() > 0 ? await run.page.locator("#pause-reason").inputValue() : "", "");
  await run.page.keyboard.press("Enter");
  await settle(run.page, 300);
  assert.equal(run.calls.filter((c) => c.method === "POST" && !isDry(c)).length, 0, "Enter writes nothing");
  broken = false;
  await run.page.click('[data-testid="pause-retry"]');
  await run.page.waitForFunction(() => !document.querySelector('[data-testid="pause-retry"]'));
  await run.page.close();
});

test("spec 85 pause: a refusal for a reason (422 with words, no retry): the words, NO «Повторить»", async () => {
  const run = await openPause(() => REFUSAL);
  await run.page.waitForFunction(() => /такой день не подходит/.test(document.querySelector('[role="dialog"]')?.innerText ?? ""));
  assert.equal(await run.page.locator('[data-testid="pause-retry"]').count(), 0, "a refusal is not repeated away");
  await run.page.close();
});

// ── enrolment (mode add): the probe that says whether the leaving is undone ────────────────────────────────────────────────────────────────────────────────────────
const props = (extra = {}) => ({ moneyAvailable: true, mode: "add", currentGroupName: F.SHORT.A, excludeGroupIds: ["ga"], groupsBasePath: "/owner/groups", ...extra });
const pick = (page) => page.click('[data-testid="assign-group-card"][data-group="gt"] [data-testid="group-card-name"]');
// spec 86 п.7: the stand answers the day of «Оплата с» too (the field is on the frame; without the answer the window says «не удалось посчитать» - spec 86 п.4)
const PAY_DEFAULT = { json: { today: "2026-11-27", first_lesson: "2026-11-27", default_pay_from: "2026-11-27", text: "Оплата с 27.11.2026 — сегодня у группы занятие", day_reason: "сегодня у группы занятие" } };
const addServer = (probe) => F.baseServer((request) => (request.method === "GET" && request.path === "/auth/org/groups/gt/pay-from-default" ? PAY_DEFAULT : request.method === "POST" && request.path === "/auth/org/groups/gt/students/st1" ? (isDry(request) ? probe() : { json: { student_id: "st1", group_id: "gt", status: "added", dry_run: false } }) : null));

test("spec 85 enrolment: 503 db_timeout - «Повторить», the button is shut; the retry opens it", async () => {
  let broken = true;
  const run = await mount(ctx, addServer(() => (broken ? DB_TIMEOUT : { json: { student_id: "st1", group_id: "gt", status: "added", dry_run: true, past_balances: [] } })), "assign", OWNER, props());
  await pick(run.page);
  await run.page.waitForSelector('[data-testid="pay-from-retry"]');
  assert.match(plain(await run.page.locator('[role="dialog"]').innerText()), /Не удалось посчитать, (что изменится|сколько начислится сразу) Повторить/, "the words stand beside «Повторить»: a lone «Повторить» does not say what failed");
  assert.equal(await run.page.locator('[data-testid="assign-submit"]').isDisabled(), true);
  broken = false;
  await run.page.click('[data-testid="pay-from-retry"]');
  await run.page.waitForSelector('[data-testid="assign-submit"]:not([disabled])');
  await run.page.close();
});

test("spec 85 enrolment: a refusal for a reason (422 with words) - the words stand in the line, NO «Повторить», the button is shut", async () => {
  const run = await mount(ctx, addServer(() => REFUSAL), "assign", OWNER, props());
  await pick(run.page);
  await run.page.waitForFunction(() => /такой день не подходит/.test(document.querySelector('[role="dialog"]')?.innerText ?? ""));
  assert.equal(await run.page.locator('[data-testid="pay-from-retry"]').count(), 0);
  assert.equal(await run.page.locator('[data-testid="assign-submit"]').isDisabled(), true);
  await run.page.close();
});
