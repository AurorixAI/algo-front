// Spec 89 п.1 (LESSONS 299): «Зачислить» is shut while the day of «Оплата с» is being read or re-read (not only after a failure).  The answer is HELD (a promise the test opens), so the frame
// «the day is on the way» is caught for certain; then the answer comes: the sum is shown and the button is open.  Both windows: the panel of a group and the card of a student.
const assert = require("node:assert/strict");
const test = require("node:test");
const { setup, plain } = require("./helpers/money2-w2.cjs");
const E = require("./helpers/enrol-v2.cjs");
const { openPage } = require("./helpers/dom-page.cjs");

const ctx = setup(test);
const wait = (p, ms) => p.waitForTimeout(ms);
const B503 = { status: 503, json: { detail: "Не сохранено, повторите", code: "db_timeout" } };
const NOMONEY = { role: "admin", org_role: "admin", payments_access: false };
const LOADING = "Считаем, что изменится…";
const def = (r) => /pay-from-default$/.test(r.path);
const written = (calls) => calls.filter((c) => c.method === "POST" && !/dry_run/.test(c.query)).length;
const SHOTS = process.env.ST89_SHOTS || "";
const D = '[data-testid="enrol-submit"]';
const C = '[data-testid="assign-submit"]';

function gate() { let open; const promise = new Promise((resolve) => { open = resolve; }); return { promise, open }; }
async function openPanel(handler, { user = E.OWNER, props = {}, width = 1280 } = {}) {
  const run = await E.openDrawer(ctx, handler, { today: E.TODAY, user, props, width });
  await E.pick(run.page, "Анвар");
  await wait(run.page, 1200);
  return run;
}
async function openCard(handler, { user = E.OWNER, props = { moneyAvailable: true }, width = 1280 } = {}) {
  const run = await openPage(ctx.browser, "enrol-v2.entry.tsx", handler, { width, height: width === 375 ? 812 : 900, today: E.TODAY });
  await run.page.evaluate(([n, u, p]) => window.mount(n, u, p), ["card", user, props]);
  await run.page.waitForSelector('[data-testid="assign-group-card"]');
  await run.page.locator('[data-testid="assign-group-card"][data-group="g2"]').first().click();
  await wait(run.page, 1200);
  return run;
}
const WINDOWS = [
  { name: "panel of a group", open: openPanel, submit: D, noMoney: { user: NOMONEY, props: { money: false, moneyAvailable: false } } },
  { name: "card of a student", open: openCard, submit: C, noMoney: { user: NOMONEY, props: { money: false, moneyAvailable: false } } },
];

for (const win of WINDOWS) {
  for (const width of [1280, 375]) {
    test(`spec 89 п.1 ${win.name} (${width}): the FIRST read of the day is held - the button is shut, «${LOADING}», Enter writes nothing; the answer comes - the button opens`, async () => {
      const held = gate();
      const base = E.server();
      const run = await win.open((r) => (def(r) ? held.promise.then(() => base(r)) : base(r)), { width });
      const { page, calls } = run;
      assert.equal(await page.locator(win.submit).isDisabled(), true, "shut while the day is read");
      assert.match(plain(await page.locator("body").innerText()), new RegExp(LOADING));
      await page.keyboard.press("Enter");
      await wait(page, 300);
      assert.equal(written(calls), 0, "nothing is written");
      if (SHOTS) { await page.mouse.move(0, 0); await page.screenshot({ path: `${SHOTS}/day-reading-${win.name.split(" ")[0]}-${width}.png`, fullPage: true }); }
      held.open();
      await page.waitForFunction((sel) => { const b = document.querySelector(sel); return b && !b.disabled; }, win.submit, { timeout: 8000 });
      assert.doesNotMatch(plain(await page.locator("body").innerText()), new RegExp(LOADING));
      await page.close();
    });

    test(`spec 89 п.1 ${win.name} (${width}): the REPEAT after a failure is held - the button stays shut, «${LOADING}», no old failure words; the answer comes - the button opens`, async () => {
      let mode = "503";
      const held = gate();
      const base = E.server();
      const run = await win.open((r) => { if (def(r)) { if (mode === "503") return B503; if (mode === "held") return held.promise.then(() => base(r)); } return base(r); }, { width });
      const { page, calls } = run;
      assert.equal(await page.locator(win.submit).isDisabled(), true);
      mode = "held";
      await page.getByRole("button", { name: "Повторить" }).click();
      await wait(page, 500);
      assert.equal(await page.locator(win.submit).isDisabled(), true, "shut while the repeat is on the way");
      const text = plain(await page.locator("body").innerText());
      assert.match(text, new RegExp(LOADING));
      assert.doesNotMatch(text, /Не удалось посчитать, сколько начислится сразу/);
      await page.keyboard.press("Enter");
      await wait(page, 300);
      assert.equal(written(calls), 0, "nothing is written");
      held.open();
      await page.waitForFunction((sel) => { const b = document.querySelector(sel); return b && !b.disabled; }, win.submit, { timeout: 8000 });
      await page.close();
    });
  }

  test(`spec 89 п.1 ${win.name}: a role WITHOUT the right to money - the day is held, the button is open, no «${LOADING}»`, async () => {
    const held = gate();
    const base = E.server();
    const run = await win.open((r) => (def(r) ? held.promise.then(() => base(r)) : base(r)), win.noMoney);
    assert.equal(await run.page.locator(win.submit).isDisabled(), false, "as before");
    assert.doesNotMatch(plain(await run.page.locator("body").innerText()), new RegExp(LOADING));
    held.open();
    await run.page.close();
  });
}
