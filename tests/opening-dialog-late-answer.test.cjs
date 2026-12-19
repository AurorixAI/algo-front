// «Остаток на начало» in the card (spec 82 p.1, p.3): the answer with the live record comes AFTER the person has begun to type.  What the person put in stays; a field he did not touch takes the answer.
// The real dialog, the server answered through `route`.  Case of the owner: debt 250 000, the person selects it and types «300», the answer comes -> «300» (not «250 000» that grows into 250 000 000).
const assert = require("node:assert/strict");
const test = require("node:test");
const { start, plain, open } = require("./helpers/money1-v.cjs");
const { reasonRefusal } = require("./helpers/opening-server.cjs");

let browser;
test.before(async () => { browser = await start(); });
test.after(async () => { await browser.close(); });

const deferred = () => { let resolve; const promise = new Promise((r) => { resolve = r; }); return { promise, resolve }; };
const ROW_OPENING = { id: "o1", paid_until: "2026-09-30", debt_amount: 250000, debt_on: "2026-09-01" };
const LIVE = { id: "o1", paid_until: "2026-09-30", debt_amount: 250000, debt_on: "2026-09-01", note: "из таблицы Excel" };
const IMPACT = { before: {}, after: {} };
const ROW = { membership_id: "m1", student_id: "st1", student_name: "Иванов", group_id: "g1", group_name: "7-А", is_primary: true, is_active: true, status: "ok", debt: 0 };

// The window of the defect: the answer / the keystroke is handled while the page is not shown again yet.  The scheduler's port is held by the test (while `__hold` is up a render waits).  The
// patch is put BEFORE the page's scripts (initScript): React takes its channel when the bundle loads, a patch put in later holds nothing - and each test CHECKS that something was held.
const HOLD = () => {
  window.__hold = false; window.__held = [];
  const Orig = window.MessageChannel;
  window.MessageChannel = function () {
    const channel = new Orig();
    const post = channel.port2.postMessage.bind(channel.port2);
    channel.port2.postMessage = (message) => { if (window.__hold) window.__held.push(() => post(message)); else post(message); };
    return channel;
  };
};
const release = (page) => page.evaluate(() => { window.__hold = false; window.__held.splice(0).forEach((f) => f()); });

const server = (gate) => (request) => {
  if (request.method === "GET" && request.path === "/auth/org/memberships/m1/opening-balance") return gate.promise.then(() => ({ json: LIVE }));
  if (request.method === "PUT" && request.path === "/auth/org/memberships/m1/opening-balance") return reasonRefusal(request) ?? { json: { opening: /dry_run/.test(request.query) ? null : { id: "o1" }, impact: IMPACT, dry_run: /dry_run/.test(request.query), row: ROW, warnings: [] } };
  return null;
};
async function show() {
  const gate = deferred();
  const run = await open(browser, "money-v.entry.tsx", "openingLive", { server: server(gate), props: { opening: ROW_OPENING }, initScript: HOLD });
  await run.page.waitForSelector("#opening-form");
  return { ...run, gate };
}
/** Let the answer come and be shown. */
async function answer(page, gate) {
  const arrived = page.waitForResponse((r) => r.url().endsWith("/opening-balance") && r.request().method() === "GET");
  gate.resolve();
  await arrived;
  await page.waitForFunction(() => document.querySelector("#opening-note") !== null);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
}
const debt = async (page) => plain(await page.locator("#opening-debt").inputValue());
const dryBodies = (calls) => calls.filter((c) => c.method === "PUT" && /dry_run/.test(c.query)).map((c) => c.body);

test("«250 000» → typed «300» → the answer: the field keeps «300», the typing goes on from it (not 250 000 000)", async () => {
  const { page, gate } = await show();
  assert.equal(await debt(page), "250 000", "the row's value is in the field at the start");
  await page.locator("#opening-debt").fill("300");
  await answer(page, gate);
  assert.equal(await debt(page), "300", "the answer does not return 250 000");
  await page.locator("#opening-debt").press("End");
  await page.keyboard.type("000");
  assert.equal(await debt(page), "300 000");
  assert.equal(await page.locator("#opening-note").inputValue(), "из таблицы Excel", "the note the person did not touch comes from the answer");
  await page.close();
});

test("a date put in before the answer stays; the untouched debt and note come from the answer", async () => {
  const { page, gate } = await show();
  await page.locator("#opening-paid-until").fill("20.10.2026");
  await answer(page, gate);
  assert.equal(await page.locator("#opening-paid-until").inputValue(), "20.10.2026");
  assert.equal(await page.locator("#opening-note").inputValue(), "из таблицы Excel");
  await page.close();
});

test("the note and the reason typed before the answer stay (the reason is never touched by it)", async () => {
  const { page, gate } = await show();
  await page.locator("#opening-note").fill("моё примечание");
  await page.locator("#opening-reason").fill("ошибка в таблице");
  await answer(page, gate);
  assert.equal(await page.locator("#opening-note").inputValue(), "моё примечание");
  assert.equal(await page.locator("#opening-reason").inputValue(), "ошибка в таблице");
  assert.equal(await debt(page), "250 000");
  await page.close();
});

test("everything together: sum, date, note, reason typed → the answer → all four stay, the save sends them", async () => {
  const { page, gate, calls } = await show();
  await page.locator("#opening-debt").fill("300 000");
  await page.locator("#opening-paid-until").fill("20.10.2026");
  await page.locator("#opening-note").fill("n1");
  await page.locator("#opening-reason").fill("причина 1");
  await answer(page, gate);
  assert.deepEqual([await debt(page), await page.locator("#opening-paid-until").inputValue(), await page.locator("#opening-note").inputValue(), await page.locator("#opening-reason").inputValue()], ["300 000", "20.10.2026", "n1", "причина 1"]);
  await page.locator('[data-testid="opening-save"]').click();
  await page.waitForFunction(() => window.__log.includes("saved"));
  const put = calls.filter((c) => c.method === "PUT" && !/dry_run/.test(c.query)).pop().body;
  assert.equal(put.debt_amount, 300000);
  assert.equal(put.paid_until, "2026-10-20");
  assert.equal(put.note, "n1");
  assert.equal(put.reason, "причина 1");
  await page.close();
});

test("after the answer the point of comparison is the answer: «Сохранить» is off while nothing differs from it; a typed sum differs", async () => {
  const { page, gate } = await show();
  await answer(page, gate);
  assert.equal(await page.locator('[data-testid="opening-save"]').isDisabled(), true);
  await page.locator("#opening-debt").fill("300 000");
  await page.waitForFunction(() => !document.querySelector('[data-testid="opening-save"]').disabled, null, { timeout: 5000 });   // the probe is back
  assert.equal(await page.locator('[data-testid="opening-save"]').isDisabled(), false);
  await page.close();
});

test("the sum written after the note keeps the note (fields hand over only what changed)", async () => {
  const { page, gate } = await show();
  await answer(page, gate);
  await page.evaluate(() => { window.__hold = true; });   // the render is held: the second keystroke is handled by the page shown BEFORE the first one
  await page.locator("#opening-note").evaluate((el) => { el.focus(); });
  await page.keyboard.type("abc");
  await page.locator("#opening-debt").focus();
  await page.keyboard.type("1");
  assert.ok(await page.evaluate(() => window.__held.length) > 0, "the show of the page was really held while the keys were typed");
  await release(page);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
  assert.match(await page.locator("#opening-note").inputValue(), /abc$/, "the note is not wiped by the sum");
  await page.close();
});

test("only the note changed: «Сохранить» stays off with the hint, no request is sent (the server writes nothing for the same sum and dates)", async () => {
  const { page, gate, calls } = await show();
  await answer(page, gate);
  await page.locator("#opening-note").fill("другое примечание");
  await page.evaluate(() => new Promise((r) => setTimeout(r, 700)));
  const save = page.locator('[data-testid="opening-save"]');
  assert.equal(await save.isDisabled(), true);
  assert.match(plain(await page.locator("#opening-why").textContent()), /Измените остаток, чтобы сохранить/);
  assert.deepEqual(dryBodies(calls), [], "no dry run for a note alone");
  // the sum changes too → the note goes with it
  await page.locator("#opening-debt").fill("260 000");
  await page.waitForFunction(() => !document.querySelector('[data-testid="opening-save"]').disabled, null, { timeout: 5000 });   // the probe is back
  assert.equal(await save.isDisabled(), false);
  await page.close();
});

test("typed in the window between the answer and the next show of the dialog: the sum stays and the answer's note comes", async () => {
  const { page, gate } = await show();
  await page.evaluate(() => { window.__hold = true; });
  const arrived = page.waitForResponse((r) => r.url().endsWith("/opening-balance") && r.request().method() === "GET");
  gate.resolve();
  await arrived;
  await page.evaluate(() => new Promise((r) => setTimeout(r, 200)));
  await page.locator("#opening-debt").fill("300");
  assert.ok(await page.evaluate(() => window.__held.length) > 0, "the answer's show was really held while the sum was typed");
  await release(page);
  await page.evaluate(() => new Promise((r) => setTimeout(r, 300)));
  assert.equal(await debt(page), "300");
  assert.equal(await page.locator("#opening-note").inputValue(), "из таблицы Excel");
  await page.close();
});
