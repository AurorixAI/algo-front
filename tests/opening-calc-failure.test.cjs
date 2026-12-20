// Spec 85 (LESSONS 299): «Остаток на начало» saves ONLY what the person saw worked out.  The dry run failed (a cut line, the REAL 503 of the server with a code, a refusal for a reason) -> the button is shut,
// Enter writes nothing, the words stand while the sum / the dates stay, a note or a reason does not wipe them; «Повторить» is there for a transient failure only (no answer, 408, 429, 5xx - a 503 carries a code too).
const assert = require("node:assert/strict");
const test = require("node:test");
const { start, plain, open } = require("./helpers/money1-v.cjs");
const { reasonRefusal } = require("./helpers/opening-server.cjs");

let browser;
test.before(async () => { browser = await start(); });
test.after(async () => { await browser.close(); });

const ROW_OPENING = { id: "o1", paid_until: null, debt_amount: 250000, debt_on: "2026-09-01" };
const LIVE = { id: "o1", paid_until: null, debt_amount: 250000, debt_on: "2026-09-01", note: "из таблицы Excel" };
const ROW = { membership_id: "m1", student_id: "st1", student_name: "Иванов", group_id: "g1", group_name: "7-А", is_primary: true, is_active: true, status: "ok", debt: 0 };
const impactOf = (debtAfter) => ({ debt_before: 250000, debt_after: debtAfter, advance_before: 0, advance_after: 0, paid_until_before: null, paid_until_after: null, charged_delta: 0 });
const GET = "/auth/org/memberships/m1/opening-balance";
const isDry = (request) => /dry_run/.test(request.query);
const puts = (calls, dry) => calls.filter((c) => c.method === "PUT" && isDry(c) === dry);
const save = (page) => page.locator('[data-testid="opening-save"]');
const settle = (page, ms = 600) => page.evaluate((t) => new Promise((r) => setTimeout(r, t)), ms);
// the REAL bodies of `auth-service/src/core/overload.py` (spec 86, LESSONS 302): `{detail: "…", code: "…"}`; the words of a busy server are about a WRITE - the screen of a calculation says its OWN words
const busy503 = (code, text) => ({ status: 503, json: { detail: text, code } });
const DB_TIMEOUT = busy503("db_timeout", "Не сохранено, повторите");
const SERVER_BUSY = busy503("server_busy", "Сервер занят. Действие могло сохраниться — обновите страницу и проверьте, прежде чем повторять");
const OURS = "Не удалось посчитать, что изменится. Без этого подтвердить нельзя.";
const REFUSAL = { status: 422, json: { detail: { code: "OPENING_RANGE", message: "Оплачено до — не раньше даты зачисления" } } };

function serverOf({ live = () => ({ json: LIVE }), probe, hasMoney = true } = {}) {
  let probes = 0;
  const answer = (request) => ({ json: { opening: null, dry_run: true, row: ROW, impact: impactOf(Number(request.body.debt_amount ?? 0)), warnings: [] } });
  return (request) => {
    if (request.method === "GET" && request.path === GET) return live();
    if (request.method === "PUT" && request.path === GET) {
      const refused = reasonRefusal(request, hasMoney);
      if (refused) return refused;
      if (isDry(request)) { probes += 1; return probe ? probe(request, probes) : answer(request); }
      return { json: { opening: { id: "o2" }, impact: impactOf(Number(request.body.debt_amount ?? 0)), dry_run: false, row: ROW, warnings: [] } };
    }
    return null;
  };
}
async function show(server, props, { width = 1280 } = {}) {
  const run = await open(browser, "money-v.entry.tsx", props.opening === undefined ? "opening" : "openingLive", { server, props, width });
  await run.page.waitForSelector("#opening-form");
  await run.page.waitForFunction(() => document.querySelector("#opening-why")?.textContent !== "Загружаем остаток…");
  return run;
}
const failed = (page) => page.waitForSelector('[data-testid="opening-calc-failed"]');
const retryCount = (page) => page.locator('[data-testid="opening-calc-retry"]').count();

for (const [name, failure, words] of [
  ["503 db_timeout (the real overload answer, it carries a code)", DB_TIMEOUT, OURS],
  ["503 server_busy", SERVER_BUSY, OURS],
  ["a cut line", { abort: true }, null],
]) {
  test(`spec 85 the probe fails (${name}): words + «Повторить», the button is shut, a typed reason / note does not wipe the words, Enter writes nothing; the retry brings the calculation and opens the button`, async () => {
    let broken = true;
    const { page, calls } = await show(serverOf({ probe: (request) => (broken ? failure : { json: { opening: null, dry_run: true, row: ROW, impact: impactOf(Number(request.body.debt_amount)), warnings: [] } }) }), { opening: ROW_OPENING, hasPayments: true });
    await page.locator("#opening-debt").fill("100 000");
    await failed(page);
    if (words) assert.equal(plain(await page.textContent('[data-testid="opening-calc-failed"]')).replace(/\s*Повторить$/, ""), words);
    assert.equal(await retryCount(page), 1, "a transient failure can be repeated");
    assert.equal(await save(page).isDisabled(), true);
    await page.locator("#opening-reason").fill("исправление остатка");
    await page.locator("#opening-note").fill("моё примечание");
    await settle(page, 700);
    assert.equal(await page.locator('[data-testid="opening-calc-failed"]').count(), 1, "the reason and the note do not wipe the words");
    assert.equal(await save(page).isDisabled(), true, "...and the button stays shut");
    await page.locator("#opening-reason").press("Enter");
    await settle(page, 300);
    assert.equal(puts(calls, false).length, 0, "Enter writes nothing: the person did not see the calculation");
    assert.equal(puts(calls, true).length, 1, "the note and the reason do not ask the calculation again");
    broken = false;
    await page.locator('[data-testid="opening-calc-retry"]').click();
    await page.waitForSelector('[data-testid="opening-impact"]:has-text("долг 100 000 сум")');
    await page.waitForFunction(() => !document.querySelector('[data-testid="opening-save"]').disabled);
    assert.equal(await page.locator('[data-testid="opening-calc-failed"]').count(), 0);
    await save(page).click();
    await page.waitForFunction(() => window.__log.includes("saved"));
    assert.deepEqual(puts(calls, false).map((c) => [c.body.debt_amount, c.body.reason, c.body.note]), [[100000, "исправление остатка", "моё примечание"]]);
    await page.close();
  });
}

test("spec 85 the probe is refused for a reason (422 with words): the server's words, NO «Повторить», the button is shut, Enter writes nothing; another sum asks again", async () => {
  const { page, calls } = await show(serverOf({ probe: (request) => (Number(request.body.debt_amount) === 100000 ? REFUSAL : { json: { opening: null, dry_run: true, row: ROW, impact: impactOf(Number(request.body.debt_amount)), warnings: [] } }) }), { opening: ROW_OPENING, hasPayments: true });
  await page.locator("#opening-debt").fill("100 000");
  await failed(page);
  assert.equal(plain(await page.textContent('[data-testid="opening-calc-failed"]')), "Оплачено до — не раньше даты зачисления");
  assert.equal(await retryCount(page), 0);
  assert.equal(await save(page).isDisabled(), true);
  await page.locator("#opening-reason").fill("исправление остатка");
  await settle(page, 600);
  assert.equal(await page.locator('[data-testid="opening-calc-failed"]').count(), 1, "a reason does not wipe a refusal");
  await page.locator("#opening-reason").press("Enter");
  await settle(page, 300);
  assert.equal(puts(calls, false).length, 0);
  await page.locator("#opening-debt").fill("120 000");
  await page.waitForSelector('[data-testid="opening-impact"]:has-text("долг 120 000 сум")');
  assert.equal(await page.locator('[data-testid="opening-calc-failed"]').count(), 0, "the sum changed: the words are gone, the new calculation stands");
  await page.waitForFunction(() => !document.querySelector('[data-testid="opening-save"]').disabled);
  await page.close();
});

test("spec 85 the live record: 503 db_timeout - words and «Повторить» (the real answer carries a code); 404 - the server's words, no «Повторить»; Save is off in both", async () => {
  let fail = true;
  const a = await show(serverOf({ live: () => (fail ? DB_TIMEOUT : { json: LIVE }) }), { opening: ROW_OPENING, hasPayments: true });
  await a.page.waitForSelector('[data-testid="opening-live-failed"]');
  assert.match(plain(await a.page.textContent('[data-testid="opening-live-failed"]')), /^Не удалось загрузить остаток\s*Повторить$/);
  assert.equal(await save(a.page).isDisabled(), true);
  fail = false;
  await a.page.getByRole("button", { name: "Повторить" }).click();
  await a.page.waitForSelector('[data-testid="opening-live-failed"]', { state: "detached" });
  await a.page.waitForFunction(() => document.querySelector("#opening-note")?.value === "из таблицы Excel");
  await a.page.close();
  const b = await show(serverOf({ live: () => ({ status: 404, json: { detail: { code: "MEMBERSHIP_NOT_FOUND", message: "Ученик в группе не найден" } } }) }), { opening: ROW_OPENING });
  await b.page.waitForSelector('[data-testid="opening-live-failed"]');
  assert.equal(plain(await b.page.textContent('[data-testid="opening-live-failed"]')), "Ученик в группе не найден");
  assert.equal(await b.page.getByRole("button", { name: "Повторить" }).count(), 0);
  assert.equal(await save(b.page).isDisabled(), true);
  await b.page.close();
});

test("spec 85 at 375: the failed calculation is seen without scrolling right after the typing", async () => {
  const run = await show(serverOf({ probe: () => DB_TIMEOUT }), { opening: ROW_OPENING, hasPayments: true }, { width: 375 });
  await run.page.locator("#opening-debt").fill("100 000");
  await failed(run.page);
  const inView = await run.page.evaluate(() => {
    const el = document.querySelector('[data-testid="opening-calc-failed"]');
    let scroller = el.parentElement;
    while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
    const box = el.getBoundingClientRect(); const view = scroller.getBoundingClientRect();
    return box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
  });
  assert.equal(inView, true);
  await run.page.close();
});
