// FRONT-TAILS Б: the clock helpers of the screen tests (tests/helpers/fixed-clock.cjs, dom-page.cjs, page-harness.cjs).
// Б1 - `Date.now` of the shifted Date reads back as written however a test puts it (assignment, defineProperty, t.mock.method, delete);
// Б2 - a single file run (no --require) stands in the world day: every shared helper pulls the clock in;
// Б3 - a test that puts its own `page.clock` over a page opened without `today` gets ITS day, not the shifted one.
const assert = require("node:assert/strict");
const test = require("node:test");
const { WORLD_TODAY } = require("./helpers/fixed-clock.cjs");
const { launch, openPage } = require("./helpers/dom-page.cjs");

const dayOfDate = () => new Date().toISOString().slice(0, 10);

test("Б1 (node): Date.now - assignment, defineProperty, delete and t.mock.method read back as written; the restored one is the shifted again", (t) => {
  assert.equal(dayOfDate(), WORLD_TODAY, "the process stands in the world day");
  const own = () => 42;
  Date.now = own;
  assert.equal(Date.now, own);
  assert.equal(Date.now(), 42);
  delete Date.now;
  assert.equal(dayOfDate(), WORLD_TODAY);
  Object.defineProperty(Date, "now", { value: own, configurable: true, writable: true });
  assert.equal(Date.now, own);
  assert.equal(Object.getOwnPropertyDescriptor(Date, "now").value, own);
  assert.equal(new Date().toISOString().slice(0, 10), WORLD_TODAY, "the constructor stays in the world day");
  delete Date.now;
  assert.notEqual(Date.now, own);
  assert.equal(dayOfDate(), WORLD_TODAY);
  const mocked = t.mock.method(Date, "now", () => 7);
  assert.equal(Date.now(), 7);
  assert.equal(Date.now.mock.callCount(), 1);
  mocked.mock.restore();
  assert.equal(dayOfDate(), WORLD_TODAY, "the restored Date.now is the shifted one, not the real one");
  assert.ok(Math.abs(Date.now() - new Date().getTime()) < 1000, "the clock keeps running");
});

let browser;
test.before(async () => { browser = await launch(); });
test.after(async () => { await browser.close(); });

test("Б1 (page): the same on the Date of a page opened without `today`", async () => {
  const { page } = await openPage(browser, "paydue.entry.tsx");
  const facts = await page.evaluate(() => {
    const out = {};
    const world = () => new Date().toISOString().slice(0, 10);
    const own = () => 42;
    Date.now = own; out.assigned = Date.now === own && Date.now() === 42;
    delete Date.now; out.afterDelete = world();
    Object.defineProperty(Date, "now", { value: own, configurable: true, writable: true });
    out.defined = Date.now === own && Object.getOwnPropertyDescriptor(Date, "now").value === own;
    delete Date.now; out.afterDefineDelete = world() + (Date.now !== own ? "" : " still own");
    return out;
  });
  assert.deepEqual(facts, { assigned: true, afterDelete: WORLD_TODAY, defined: true, afterDefineDelete: WORLD_TODAY });
  await page.close();
});

test("Б3: `page.clock.setFixedTime(X)` + reload on a page opened without `today`: the page sees X, not the shifted world day", async () => {
  const X = "2026-12-05";
  const { page } = await openPage(browser, "paydue.entry.tsx");
  assert.equal(await page.evaluate(() => new Date().toISOString().slice(0, 10)), WORLD_TODAY, "before: the world day");
  await page.clock.setFixedTime(new Date(`${X}T07:00:00Z`));
  await page.reload();
  const seen = await page.evaluate(() => ({ iso: new Date().toISOString(), now: new Date(Date.now()).toISOString() }));
  assert.equal(seen.iso.slice(0, 10), X, `page.clock won over the shift: ${JSON.stringify(seen)}`);
  assert.equal(seen.now.slice(0, 10), X);
  await page.close();
});

test("Б4: the timers of a page with a day of its own fire however far the world day is from the real one (22.12.2026: 24.8 days after 27.11 the timers of Playwright's clock overflowed)", async () => {
  const { page } = await openPage(browser, "paydue.entry.tsx", () => null, { today: "2026-11-09" });
  const seen = await page.evaluate(() => new Promise((resolve) => {
    const giveUp = performance.now();
    setTimeout(() => resolve({ day: new Date().toISOString().slice(0, 10), open: giveUp }), 50);
  }));
  assert.equal(seen.day, "2026-11-09");
  assert.ok(seen.open < 60 * 60 * 1000, `the page thinks it has been open for ${Math.round(seen.open / 86400000)} days`);
  await page.close();
});
