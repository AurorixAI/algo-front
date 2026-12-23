// «Остаток на начало» у ученика с оплатами (spec 83 пп.1-4): the probe goes with the reason of a probe (the server asks for one over money), the field of the reason is where the server wants it,
// «Сохранить» waits for the live record and the probe, the record removed by somebody else is an empty record.  The server is the fake of `helpers/opening-server.cjs` (422 `REASON_REQUIRED` without a reason, as in life).
const assert = require("node:assert/strict");
const test = require("node:test");
const { start, plain, open } = require("./helpers/money1-v.cjs");
const { reasonRefusal } = require("./helpers/opening-server.cjs");

let browser;
test.before(async () => { browser = await start(); });
test.after(async () => { await browser.close(); });

const NB = " ";
const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const ROW_OPENING = { id: "o1", paid_until: null, debt_amount: 250000, debt_on: "2026-09-01" };
const LIVE = { id: "o1", paid_until: null, debt_amount: 250000, debt_on: "2026-09-01", note: "из таблицы Excel" };
const ROW = { membership_id: "m1", student_id: "st1", student_name: "Иванов", group_id: "g1", group_name: "7-А", is_primary: true, is_active: true, status: "ok", debt: 0 };
// the student owes 250 000 on the opening day and has paid 300 000 since: a change of the debt moves the balance, the server warns that the cover changes
const impactOf = (debtAfter) => ({ debt_before: 250000, debt_after: debtAfter, advance_before: 0, advance_after: 0, paid_until_before: null, paid_until_after: null, charged_delta: 0 });
const WARNING = { code: "OPENING_OVER_PAYMENTS", message: `У ученика уже есть оплаты на 300${NB}000${NB}сум — покрытие изменится` };
const GET = "/auth/org/memberships/m1/opening-balance";
const isDry = (request) => /dry_run/.test(request.query);
const puts = (calls, dry) => calls.filter((c) => c.method === "PUT" && isDry(c) === dry);
const save = (page) => page.locator('[data-testid="opening-save"]');
/** Seen without scrolling: the box of the element is inside the box of the scrolling body of the window (the one that clips it). */
const seen = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return false;
  let scroller = el.parentElement;
  while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) scroller = scroller.parentElement;
  const box = el.getBoundingClientRect();
  const view = scroller ? scroller.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
  return box.top >= view.top - 1 && box.bottom <= view.bottom + 1;
}, selector);
const settle = (page, ms = 600) => page.evaluate((t) => new Promise((r) => setTimeout(r, t)), ms);

/** `live`: what the GET gives (a function of the call number); `probe`: what a dry run gives (a function of the request, may be late). */
function serverOf({ live = () => ({ json: LIVE }), probe = (request) => ({ json: { opening: null, dry_run: true, row: ROW, impact: impactOf(Number(request.body.debt_amount ?? 0)), warnings: [WARNING] } }), hasMoney = true } = {}) {
  let reads = 0;
  return (request) => {
    if (request.method === "GET" && request.path === GET) { reads += 1; return live(reads); }
    if (request.method === "PUT" && request.path === GET) {
      const refused = reasonRefusal(request, hasMoney);
      if (refused) return refused;
      if (isDry(request)) return probe(request);
      return { json: { opening: { id: "o2" }, impact: impactOf(Number(request.body.debt_amount ?? 0)), dry_run: false, row: ROW, warnings: [] } };
    }
    return null;
  };
}
async function show(server, props, { settled = true, width = 1280 } = {}) {
  const run = await open(browser, "money-v.entry.tsx", props.opening === undefined ? "opening" : "openingLive", { server, props, width });
  await run.page.waitForSelector("#opening-form");
  if (settled) await run.page.waitForFunction(() => document.querySelector("#opening-why")?.textContent !== "Загружаем остаток…");
  return run;
}

test("п.1 a student with payments: the probe goes with the reason of a probe, «Что изменится» and the tick are shown before the save; the save carries the person's reason", async () => {
  const { page, calls } = await show(serverOf(), { opening: ROW_OPENING, hasPayments: true });
  await page.locator("#opening-debt").fill("260 000");
  await page.waitForSelector('[data-testid="opening-impact"]');
  await page.waitForSelector('[data-testid="opening-over-payments"]');
  assert.deepEqual(puts(calls, true).map((c) => c.body.reason), ["Проверка последствий"], "the probe has the reason of a probe, not an empty one");
  assert.match(plain(await page.textContent('[data-testid="opening-impact"]')), /Что изменится\s*Остаток: долг 250 000 сум → долг 260 000 сум/);
  assert.match(plain(await page.textContent('[data-testid="opening-over-payments"]')), /У ученика уже есть оплаты на 300 000 сум — покрытие изменится\s?Понятно, покрытие изменится/);
  assert.equal(await save(page).isDisabled(), true, "the cover changes: the tick first");
  await page.check('[data-testid="opening-over-payments-ok"]');
  await page.locator("#opening-reason").fill("исправление остатка");
  assert.equal(await save(page).isDisabled(), false);
  await save(page).click();
  await page.waitForFunction(() => window.__log.includes("saved"));
  assert.deepEqual(puts(calls, false).map((c) => [c.body.debt_amount, c.body.reason]), [[260000, "исправление остатка"]], "the typed reason goes to the write, never the reason of a probe");
  await page.close();
});

test("п.2 no record yet, the payments are not visible in the row: the refusal (the server's words) brings the field with the focus, the typed sum stays, the save goes with the reason", async () => {
  const { page, calls } = await show(serverOf({ probe: (request) => ({ json: { opening: null, dry_run: true, row: ROW, impact: impactOf(Number(request.body.debt_amount ?? 0)), warnings: [] } }) }), {});
  assert.equal(await page.locator("#opening-reason").count(), 0, "nothing asks for a reason until the server does");
  await page.locator("#opening-debt").fill("250 000");
  await page.locator("#opening-debt-on").fill("01.09.2026");
  await page.waitForSelector('[data-testid="opening-impact"]');
  await save(page).click();
  await page.waitForSelector("#opening-reason");
  assert.equal(plain(await page.textContent('[role="alert"]')), "У ученика уже есть оплаты: укажите причину изменения остатка (от 3 до 500 символов)", "the refusal is the server's words as they are: no addition «ниже» (the field is above the line)");
  assert.doesNotMatch(plain(await page.textContent("#opening-form")), /ниже/, "no «ниже» anywhere in the window");
  assert.equal(await page.evaluate(() => document.activeElement?.id), "opening-reason", "the focus is in the field");
  assert.equal(plain(await page.locator("#opening-debt").inputValue()), "250 000", "what was typed is not lost");
  await page.keyboard.type("первый остаток при оплатах");
  await save(page).click();
  await page.waitForFunction(() => window.__log.includes("saved"));
  assert.deepEqual(puts(calls, false).map((c) => [c.body.debt_amount, c.body.reason]), [[250000, undefined], [250000, "первый остаток при оплатах"]], "first the write without a reason (refused, nothing written), then the write with it");
  await page.close();
});

test("п.2 the row shows payments: the field of the reason is there from the start, a first record is saved with it", async () => {
  const { page, calls } = await show(serverOf(), { hasPayments: true });
  await page.waitForSelector("#opening-reason");
  await page.locator("#opening-debt").fill("250 000");
  await page.locator("#opening-debt-on").fill("01.09.2026");
  await page.waitForSelector('[data-testid="opening-over-payments"]');
  await page.check('[data-testid="opening-over-payments-ok"]');
  await page.locator("#opening-reason").fill("перенесено из таблицы");
  await save(page).click();
  await page.waitForFunction(() => window.__log.includes("saved"));
  assert.equal(puts(calls, false).length, 1, "no refusal on the way: one write");
  assert.equal(puts(calls, false)[0].body.reason, "перенесено из таблицы");
  await page.close();
});

test("84.2 at 375: the plaque «покрытие изменится» stands, the tick is off: the closed button names the reason in `opening-why`, seen without scrolling; after the tick no line, the button is open", async () => {
  const { page } = await show(serverOf(), { opening: ROW_OPENING, hasPayments: true }, { width: 375 });
  await page.locator("#opening-debt").fill("260 000");
  await page.locator("#opening-reason").fill("исправление остатка");
  await page.waitForSelector('[data-testid="opening-over-payments"]');
  await settle(page, 300);
  assert.equal(await save(page).isDisabled(), true);
  assert.equal(plain(await page.textContent("#opening-why")), "Отметьте, что покрытие изменится");
  assert.equal(await seen(page, "#opening-why"), true, "the reason of the closed button is in the view at once");
  await page.check('[data-testid="opening-over-payments-ok"]');
  assert.equal(await page.locator("#opening-why").count(), 0, "after the tick no line");
  assert.equal(await save(page).isDisabled(), false);
  await page.close();
});

test("п.3 «Сохранить» waits for the live record: no probe, no save (Enter too) until it comes; then for the probe (Enter too)", async () => {
  const live = deferred();
  const probe = deferred();
  const { page, calls } = await show(serverOf({ live: () => live.promise.then(() => ({ json: LIVE })), probe: (request) => probe.promise.then(() => ({ json: { opening: null, dry_run: true, row: ROW, impact: impactOf(Number(request.body.debt_amount ?? 0)), warnings: [] } })) }), { opening: ROW_OPENING, hasPayments: true }, { settled: false });
  await page.locator("#opening-debt").fill("260 000");
  await page.locator("#opening-reason").fill("исправление остатка");
  await settle(page, 700);
  assert.equal(await save(page).isDisabled(), true);
  assert.equal(plain(await page.textContent("#opening-why")), "Загружаем остаток…");
  await page.locator("#opening-debt").press("Enter");
  await settle(page, 300);
  assert.deepEqual([puts(calls, true).length, puts(calls, false).length], [0, 0], "no probe and no write while the live record is not here");
  live.resolve();
  await page.waitForFunction(() => /Считаем, что изменится/.test(document.querySelector("#opening-why")?.textContent ?? ""));
  assert.equal(plain(await page.locator("#opening-debt").inputValue()), "260 000", "the typed sum stays");
  assert.equal(await save(page).isDisabled(), true, "the probe is on its way");
  await page.locator("#opening-debt").press("Enter");
  await settle(page, 300);
  assert.equal(puts(calls, false).length, 0, "Enter does not write before the probe is back");
  probe.resolve();
  await page.waitForFunction(() => !document.querySelector('[data-testid="opening-save"]').disabled || document.querySelector('[data-testid="opening-over-payments"]'));
  await page.check('[data-testid="opening-over-payments-ok"]').catch(() => undefined);
  assert.equal(await save(page).isDisabled(), false);
  await page.close();
});

test("п.3 the live record did not load (no code): OUR words «Не удалось загрузить остаток» and «Повторить», «Сохранить» is off, nothing is written; the retry brings the record", async () => {
  let fail = true;
  const again = deferred();
  const { page, calls } = await show(serverOf({ live: () => (fail ? { abort: true } : again.promise.then(() => ({ json: LIVE }))) }), { opening: ROW_OPENING, hasPayments: true }, { settled: false });
  await page.waitForSelector('[data-testid="opening-live-failed"]');
  assert.match(plain(await page.textContent('[data-testid="opening-live-failed"]')), /^Не удалось загрузить остаток\s*Повторить$/);
  await page.locator("#opening-debt").fill("260 000");
  await settle(page, 700);
  assert.equal(await save(page).isDisabled(), true);
  await page.locator("#opening-debt").press("Enter");
  await settle(page, 300);
  assert.deepEqual([puts(calls, true).length, puts(calls, false).length], [0, 0]);
  fail = false;
  await page.getByRole("button", { name: "Повторить" }).click();
  // the words of the failure go away with the CLICK, the record comes later: until it is here nothing can be saved
  await page.waitForSelector('[data-testid="opening-live-failed"]', { state: "detached" });
  assert.equal(await save(page).isDisabled(), true, "the record is still on its way");
  again.resolve();
  await page.waitForFunction(() => document.querySelector("#opening-note")?.value === "из таблицы Excel");
  assert.equal(plain(await page.locator("#opening-debt").inputValue()), "260 000", "the typed sum stays");
  await page.close();
});

test("п.3 the live record is refused for a reason (404 with words; the real GET gives no 403 here, LESSONS 299): the server's words, no «Повторить» (a refusal is not repeated away), «Сохранить» is off", async () => {
  const { page } = await show(serverOf({ live: () => ({ status: 404, json: { detail: { code: "MEMBERSHIP_NOT_FOUND", message: "Ученик в группе не найден" } } }) }), { opening: ROW_OPENING }, { settled: false });
  await page.waitForSelector('[data-testid="opening-live-failed"]');
  assert.equal(plain(await page.textContent('[data-testid="opening-live-failed"]')), "Ученик в группе не найден");
  assert.equal(await page.getByRole("button", { name: "Повторить" }).count(), 0);
  assert.equal(await save(page).isDisabled(), true);
  await page.close();
});

test("п.3 the live record: the REAL 503 `db_timeout` (it carries a code) is transient: OUR words (spec 86 п.3: the words of a busy write do not stand on a read of the record) and «Повторить», «Сохранить» is off", async () => {
  const { page } = await show(serverOf({ live: () => ({ status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } }) }), { opening: ROW_OPENING }, { settled: false });
  await page.waitForSelector('[data-testid="opening-live-failed"]');
  assert.match(plain(await page.textContent('[data-testid="opening-live-failed"]')), /^Не удалось загрузить остаток\s*Повторить$/);
  assert.equal(await save(page).isDisabled(), true);
  await page.close();
});

test("п.4 the record was removed by somebody else (the answer is null): an empty record, no words made up; what the person typed stays, the note and the reason too", async () => {
  const gate = deferred();
  const { page, calls } = await show(serverOf({ live: () => gate.promise.then(() => ({ raw: "null" })) }), { opening: ROW_OPENING }, { settled: false });
  await page.locator("#opening-note").fill("моё примечание");
  gate.resolve();
  await page.waitForFunction(() => document.querySelector("#opening-why")?.textContent !== "Загружаем остаток…");
  assert.equal(plain(await page.locator("#opening-debt").inputValue()), "", "the sum of the row is gone with the record");
  assert.equal(await page.locator("#opening-debt-on").inputValue(), "");
  assert.equal(await page.locator("#opening-note").inputValue(), "моё примечание");
  assert.doesNotMatch(plain(await page.locator("body").innerText()), /уже убрали|убран|удалён/i, "no sentence is made up");
  assert.equal(await save(page).isDisabled(), true, "an empty form over no record: nothing to save");
  assert.match(plain(await save(page).textContent()), /^Сохранить$/, "not «Убрать остаток»: there is nothing to remove");
  assert.equal(await page.locator("#opening-reason").count(), 0, "no record, no payments in the row: no reason is asked");
  await page.locator("#opening-debt").fill("100 000");
  await page.locator("#opening-debt-on").fill("01.09.2026");
  await page.waitForSelector('[data-testid="opening-impact"]');
  assert.equal(puts(calls, false).length, 0);
  await page.close();
});

test("п.4 the answer is null after the person typed a sum: the sum is a first record of his own (the probe goes for it)", async () => {
  const gate = deferred();
  const { page, calls } = await show(serverOf({ live: () => gate.promise.then(() => ({ raw: "null" })), hasMoney: false }), { opening: ROW_OPENING }, { settled: false });
  await page.locator("#opening-debt").fill("300 000");
  await page.locator("#opening-debt-on").fill("31.08.2026");
  gate.resolve();
  await page.waitForSelector('[data-testid="opening-impact"]');
  await page.waitForSelector('[data-testid="opening-impact"]:has-text("Остаток:")');
  assert.equal(plain(await page.locator("#opening-debt").inputValue()), "300 000");
  assert.equal(puts(calls, true).at(-1).body.debt_amount, 300000);
  await page.waitForFunction(() => !document.querySelector('[data-testid="opening-save"]').disabled || document.querySelector('[data-testid="opening-over-payments"]'));
  await page.close();
});

test("два запроса подряд: the late answer of the first probe does not replace the second (the numbers of the second are shown)", async () => {
  const first = deferred();
  const probe = (request) => {
    const debt = Number(request.body.debt_amount);
    const answer = () => ({ json: { opening: null, dry_run: true, row: ROW, impact: impactOf(debt), warnings: [] } });
    return debt === 260000 ? first.promise.then(answer) : answer();
  };
  const { page, calls } = await show(serverOf({ probe }), { opening: ROW_OPENING, hasPayments: true });
  await page.locator("#opening-debt").fill("260 000");
  await page.waitForFunction(() => document.querySelector("#opening-why")?.textContent?.includes("Считаем"));
  await page.evaluate(() => new Promise((r) => setTimeout(r, 450)));      // the first probe has left (the debounce is 350 ms)
  await page.locator("#opening-debt").fill("270 000");
  await page.waitForSelector('[data-testid="opening-impact"]:has-text("долг 270 000 сум")');
  first.resolve();
  await settle(page, 400);
  assert.equal(calls.filter((c) => c.method === "PUT" && isDry(c)).length, 2);
  assert.match(plain(await page.textContent('[data-testid="opening-impact"]')), /долг 250 000 сум → долг 270 000 сум/);
  assert.doesNotMatch(plain(await page.textContent('[data-testid="opening-impact"]')), /260 000/);
  await page.close();
});

test("220 at 375: the refusal and the field of the reason are both seen at once after the press; the failure of the live record is seen without scrolling", async () => {
  const run = await show(serverOf({ probe: (request) => ({ json: { opening: null, dry_run: true, row: ROW, impact: { ...impactOf(Number(request.body.debt_amount ?? 0)), debt_before: 0 }, warnings: [] } }) }), {}, { width: 375 });
  await run.page.locator("#opening-debt").fill("250 000");
  await run.page.locator("#opening-debt-on").fill("01.09.2026");
  await run.page.waitForSelector('[data-testid="opening-impact"]:has-text("Остаток")');
  await save(run.page).click();
  await run.page.waitForSelector("#opening-reason");
  await settle(run.page, 300);
  assert.equal(await seen(run.page, '[role="alert"]'), true, "the refusal is in the view");
  assert.equal(await seen(run.page, "#opening-reason"), true, "the field is in the view with it");
  await run.page.close();
  const failed = await show(serverOf({ live: () => ({ abort: true }) }), { opening: ROW_OPENING, hasPayments: true }, { width: 375, settled: false });
  await failed.page.waitForSelector('[data-testid="opening-live-failed"]');
  assert.equal(await seen(failed.page, '[data-testid="opening-live-failed"]'), true, "the failure of the live record is in the view of a phone, not at the end of the form");
  await failed.page.close();
});

// the table «отказ сервера → что видит человек» of the window: every other code of the endpoint is the server's sentence in the red line under the form, the window stays open, what was typed stays
for (const [status, code, message] of [
  [422, "OPENING_RANGE", "Долг на дату — не позже дня зачисления"],
  [409, "OPENING_NOT_ALLOWED", "Остаток нельзя внести: ученик пришёл переводом"],
  [409, "STUDENT_ARCHIVED", "Ученик в архиве — сначала верните его"],
  [403, "OPENING_OWNER_ONLY", "Учёт запущен — остаток на начало вносит и меняет владелец"],
]) {
  test(`the write is refused with ${code}: the server's sentence under the form, the window stays, the typed sum and the reason stay`, async () => {
    const server = (request) => (request.method === "PUT" && !isDry(request) ? { status, json: { detail: { code, message } } } : serverOf({ probe: (r) => ({ json: { opening: null, dry_run: true, row: ROW, impact: impactOf(Number(r.body.debt_amount)), warnings: [] } }) })(request));
    const { page } = await show(server, { opening: ROW_OPENING, hasPayments: true });
    await page.locator("#opening-debt").fill("260 000");
    await page.locator("#opening-reason").fill("исправление остатка");
    await page.waitForSelector('[data-testid="opening-impact"]');
    await page.waitForFunction(() => !document.querySelector('[data-testid="opening-save"]').disabled);
    await save(page).click();
    await page.waitForSelector('[role="alert"]');
    assert.equal(plain(await page.textContent('[role="alert"]')), message);
    assert.equal(await page.locator("#opening-form").count(), 1, "the window is open");
    assert.equal(plain(await page.locator("#opening-debt").inputValue()), "260 000");
    assert.equal(await page.locator("#opening-reason").inputValue(), "исправление остатка");
    await page.close();
  });
}

test("the probe is refused with a code (OPENING_RANGE): the server's sentence is shown at once, not after the save (the 403 of a role without the right: «Б1 остаток» of ledger-freeze-front)", async () => {
  const words = "Оплачено до — не раньше даты зачисления";
  const { page } = await show(serverOf({ probe: () => ({ status: 422, json: { detail: { code: "OPENING_RANGE", message: words } } }) }), { opening: ROW_OPENING, hasPayments: true });
  await page.locator("#opening-debt").fill("260 000");
  await page.waitForSelector('[role="alert"]');
  assert.equal(plain(await page.textContent('[role="alert"]')), words);
  assert.equal(await save(page).isDisabled(), true, "a refused calculation shuts the button (spec 85)");
  await page.close();
});
